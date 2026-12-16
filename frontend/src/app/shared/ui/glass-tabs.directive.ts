import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * Where the active tab sits in its track: the physical offset from the track's left edge, and its
 * width. Layout offsets ignore transforms (the bar shrinks a little while scrolling) and stay
 * physical in Arabic, where the first tab is on the right, so the lens lands on the tab either way.
 */
export const lensBox = (track: HTMLElement, active: HTMLElement) => {
  // offsetLeft counts from the nearest positioned ancestor, which the CSS makes the track.
  let x = active.offsetLeft;
  if (active.offsetParent !== track) x -= track.offsetLeft;
  return { x, w: active.offsetWidth };
};

/** Below this, the page is near its top and the bar always shows in full. */
const TOP = 64;
/** Scrolls smaller than this are a finger resting, not a direction. */
const NUDGE = 6;

/** True while the bar should be compact: shrink on the way down the page, grow back on the way up. */
export const nextCompact = (compact: boolean, lastY: number, y: number) => {
  if (y <= TOP) return false;
  if (y - lastY > NUDGE) return true;
  if (lastY - y > NUDGE) return false;
  return compact;
};

/**
 * The glass tab bar's moving parts. On the tab track, it places the lens (the glass pill behind
 * the active tab) through `--lens-x` / `--lens-w`, wherever the active tab is: after navigating,
 * when the tabs change (organizer or player), when the language flips the order, or when the bar
 * resizes. While the lens travels it sets `data-moving` for the short stretch. It also marks the
 * bar `data-compact` while the page scrolls down. The CSS does the drawing, and drops the motion
 * for people who turned animations off.
 */
@Directive({ selector: '[appGlassTabs]' })
export class GlassTabsDirective {
  constructor() {
    const track = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const bar = (track.closest('nav') ?? track) as HTMLElement;
    let lastX: number | null = null;
    let settle = 0;

    const place = () => {
      const active = track.querySelector<HTMLElement>('.tab.on');
      if (!active) { track.style.setProperty('--lens-w', '0px'); return; }
      const { x, w } = lensBox(track, active);
      track.style.setProperty('--lens-x', `${x}px`);
      track.style.setProperty('--lens-w', `${w}px`);
      if (lastX !== null && Math.abs(x - lastX) > 1) {
        track.dataset['moving'] = '';
        clearTimeout(settle);
        settle = window.setTimeout(() => delete track.dataset['moving'], 450);
      }
      lastX = x;
    };

    // routerLinkActive toggles the "on" class; the tab list changes with the role.
    const tabs = new MutationObserver(place);
    tabs.observe(track, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    // Switching language flips the order of the tabs without changing their size.
    const page = new MutationObserver(place);
    page.observe(document.documentElement, { attributes: true, attributeFilter: ['dir', 'lang'] });
    const size = new ResizeObserver(place);
    size.observe(track);
    place();

    // One light listener, read at most once a frame.
    let lastY = window.scrollY, compact = false, queued = false;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const y = window.scrollY;
        const next = nextCompact(compact, lastY, y);
        lastY = y;
        if (next === compact) return;
        compact = next;
        if (compact) bar.dataset['compact'] = '';
        else delete bar.dataset['compact'];
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    inject(DestroyRef).onDestroy(() => {
      tabs.disconnect();
      page.disconnect();
      size.disconnect();
      clearTimeout(settle);
      window.removeEventListener('scroll', onScroll);
    });
  }
}
