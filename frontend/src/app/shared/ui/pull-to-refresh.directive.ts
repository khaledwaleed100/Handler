import { DestroyRef, Directive, ElementRef, NgZone, inject, input } from '@angular/core';

const SHOW_AT = 60; // px the circle must travel before letting go refreshes

/**
 * Pull down from the top of the screen to refresh, like native apps:
 * `<div class="page" [pullToRefresh]="reload">` where `reload` returns a promise. Screens without
 * their own get the app-wide one on <main>, which opens the screen afresh.
 * Touch only; the football bounces until the promise settles.
 */
@Directive({ selector: '[pullToRefresh]' })
export class PullToRefreshDirective {
  action = input.required<() => Promise<unknown>>({ alias: 'pullToRefresh' });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const zone = inject(NgZone);
    // Screens can have their own; the app-wide one (on <main>) leaves those to them.
    host.setAttribute('data-ptr', '');
    const circle = document.createElement('div');
    circle.className = 'ptr';
    circle.setAttribute('aria-hidden', 'true');
    // A football: it rolls as you pull, and bounces while the page refreshes.
    circle.innerHTML = '<svg class="ptr-ball" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">'
      + '<circle cx="12" cy="12" r="9.2" /><path d="M12 7.6l3.1 2.3-1.2 3.6h-3.8l-1.2-3.6z" fill="currentColor" />'
      + '<path d="M12 2.8v4.8M15.1 9.9l4.4-1.4M13.9 13.5l2.7 3.8M10.1 13.5l-2.7 3.8M8.9 9.9L4.5 8.5" /></svg>';
    document.body.appendChild(circle);

    let startY: number | null = null;
    let distance = 0;
    let busy = false;

    const place = (d: number) => {
      circle.style.transform = `translate(-50%, ${d}px) rotate(${d * 3}deg)`;
      circle.style.opacity = String(Math.min(1, d / SHOW_AT));
    };
    const reset = () => {
      circle.classList.remove('dragging', 'ready', 'spinning');
      place(0);
      startY = null;
      distance = 0;
    };

    const onStart = (e: TouchEvent) => {
      // Only from the very top, one finger, and not while a sheet or dialog is open.
      if (busy || window.scrollY > 0 || e.touches.length !== 1 || document.querySelector('.sheet-backdrop')) return;
      if ((e.target as Element | null)?.closest?.('[data-ptr]') !== host) return;
      startY = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (startY === null) return;
      const pulled = e.touches[0].clientY - startY;
      if (pulled <= 0 || window.scrollY > 0) { if (distance) reset(); return; }
      distance = Math.min(100, pulled * 0.5);
      circle.classList.add('dragging');
      const ready = distance >= SHOW_AT;
      if (ready && !circle.classList.contains('ready')) { try { navigator.vibrate?.(8); } catch { /* no vibration */ } }
      circle.classList.toggle('ready', ready);
      place(distance);
    };
    const onEnd = () => {
      if (startY === null) return;
      if (distance < SHOW_AT) { reset(); return; }
      busy = true;
      circle.classList.remove('dragging', 'ready');
      circle.classList.add('spinning');
      circle.style.transform = `translate(-50%, ${SHOW_AT}px)`;
      // The ball bounces at least a moment, so a quick refresh still reads as one.
      const minimum = new Promise(r => setTimeout(r, 600));
      zone.run(() => Promise.all([Promise.resolve().then(() => this.action()()), minimum]))
        .catch(() => undefined)
        .finally(() => { busy = false; reset(); });
    };

    zone.runOutsideAngular(() => {
      host.addEventListener('touchstart', onStart, { passive: true });
      host.addEventListener('touchmove', onMove, { passive: true });
      host.addEventListener('touchend', onEnd);
      host.addEventListener('touchcancel', reset);
    });
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('touchstart', onStart);
      host.removeEventListener('touchmove', onMove);
      host.removeEventListener('touchend', onEnd);
      host.removeEventListener('touchcancel', reset);
      circle.remove();
    });
  }
}
