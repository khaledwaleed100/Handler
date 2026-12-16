import { DestroyRef, Directive, ElementRef, Injectable, OnDestroy, WritableSignal, effect, inject, output, untracked } from '@angular/core';
import { stillPlease } from './motion';
import { CanDeactivateFn, Router } from '@angular/router';

/** Angular numbers history entries from here. */
const FIRST_PAGE = 0;

interface Entry { close: () => void; lock: boolean }

/**
 * Things the phone's Back button should undo before it leaves the screen: open pop-ups (sheets and
 * confirmations) and the later steps of a multi-step screen (see backThroughSteps). While a pop-up is
 * open the page behind can't scroll.
 */
@Injectable({ providedIn: 'root' })
export class PopupService {
  private stack: Entry[] = [];
  private locked = false;
  private scrolled = 0;
  /** The pop-up was opened on an extra history entry (see keepBack). */
  private buffered = false;

  constructor() {
    window.addEventListener('popstate', () => {
      if (!this.buffered || !this.stack.length) return;
      this.buffered = false;
      this.dismissTop();
      // The screen updates on its next render (a pop-up goes; a step may stay for one more Back): look again then.
      setTimeout(() => { if (this.stack.length) this.keepBack(); });
    });
  }

  /** `lock: false` for something that is not a pop-up: the page behind keeps scrolling. */
  open(close: () => void, { lock = true } = {}) {
    if (this.stack.some(e => e.close === close)) return;
    if (!this.stack.length) this.keepBack();
    if (lock && !this.locked) this.lock();
    this.stack.push({ close, lock });
  }

  /**
   * On the first screen there is nothing to go back to, so Back would leave the app before the
   * guard below could close the pop-up. One extra entry for the same screen gives Back something to do.
   */
  private keepBack() {
    const state = history.state as { popupBuffer?: boolean; navigationId?: number; ɵrouterPageId?: number } | null;
    this.buffered = !!state?.popupBuffer;
    if (this.buffered || (state?.ɵrouterPageId ?? 0) > FIRST_PAGE) return;
    history.pushState({ ...state, popupBuffer: true }, '');
    this.buffered = true;
  }

  closed(close: () => void) {
    const i = this.stack.map(e => e.close).lastIndexOf(close);
    if (i < 0) return;
    this.stack.splice(i, 1);
    if (this.locked && !this.stack.some(e => e.lock)) this.unlock();
  }

  /** Closes the newest pop-up. False when none is open. */
  dismissTop(): boolean {
    const top = this.stack[this.stack.length - 1];
    top?.close();
    return !!top;
  }

  // Pinning the body is the only way that also holds on iPhone.
  private lock() {
    this.locked = true;
    this.scrolled = window.scrollY;
    Object.assign(document.body.style, { position: 'fixed', top: `-${this.scrolled}px`, left: '0', right: '0' });
  }

  private unlock() {
    this.locked = false;
    Object.assign(document.body.style, { position: '', top: '', left: '', right: '' });
    const y = this.scrolled;
    const path = location.pathname;
    window.scrollTo(0, y);
    // Closing with Back: the browser then moves the page itself, so put it back where it was.
    const stay = () => { if (!this.locked && window.scrollY !== y) window.scrollTo(0, y); };
    requestAnimationFrame(stay);
    for (const ms of [50, 150]) setTimeout(() => { if (location.pathname === path) stay(); }, ms);
  }
}

/** After a drag down: a quick flick (px/ms) or a drag past a third of the sheet closes it. */
export const releaseSheet = (dy: number, velocity: number, height: number): 'close' | 'stay' =>
  dy > 0 && (velocity > 0.6 || dy > height * 0.35) ? 'close' : 'stay';

/** The handle zone at the top of a sheet where a drag starts (px). */
const GRAB = 48;

/**
 * Put on every pop-up's backdrop: `<div class="sheet-backdrop" appSheet (dismiss)="close()">`.
 * On phones the sheet can also be dragged down by its top edge: a flick or a long drag closes it,
 * anything else springs back.
 */
@Directive({ selector: '[appSheet]' })
export class SheetDirective implements OnDestroy {
  private popups = inject(PopupService);
  dismiss = output<void>();
  private readonly close = () => this.dismiss.emit();

  constructor() {
    this.popups.open(this.close);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let sheet: HTMLElement | null = null, startY = 0, dy = 0;
    let samples: { t: number; y: number }[] = [];
    // Touch events, not pointer events: a sheet scrolls, and the browser cancels pointer events as
    // soon as it starts a scroll, while a touchmove can still say "this is a drag, not a scroll".
    host.addEventListener('touchstart', e => {
      const target = (e.target as Element).closest<HTMLElement>('.sheet');
      if (!target || e.touches.length !== 1 || window.innerWidth >= 640 || target.scrollTop > 0) return;
      if (e.touches[0].clientY - target.getBoundingClientRect().top > GRAB) return;
      sheet = target;
      startY = e.touches[0].clientY;
      dy = 0;
      samples = [{ t: e.timeStamp, y: startY }];
      sheet.style.transition = 'none';
    }, { passive: true });
    host.addEventListener('touchmove', e => {
      if (!sheet) return;
      const y = e.touches[0].clientY;
      dy = y - startY;
      if (dy > 0) e.preventDefault(); // dragging down moves the sheet, not the page
      sheet.style.translate = `0 ${dy > 0 ? dy : dy * 0.2}px`;
      samples.push({ t: e.timeStamp, y });
      if (samples.length > 6) samples.shift();
    }, { passive: false });
    const end = () => {
      if (!sheet) return;
      const s = sheet;
      sheet = null;
      // Speed over the last moments of the drag, not the whole of it.
      const first = samples[0], last = samples[samples.length - 1];
      const velocity = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      const still = stillPlease();
      if (releaseSheet(dy, velocity, s.offsetHeight) === 'close') {
        if (still) { this.close(); return; }
        s.style.transition = 'translate .18s var(--ease-out)';
        s.style.translate = `0 ${s.offsetHeight}px`;
        setTimeout(this.close, 180);
      } else {
        // A faster release springs back quicker, like a real spring.
        s.style.transition = still ? 'none' : `translate ${Math.max(0.2, 0.45 - Math.abs(velocity) * 0.2)}s var(--ease-spring)`;
        s.style.translate = '';
      }
    };
    host.addEventListener('touchend', end);
    host.addEventListener('touchcancel', end);
  }

  ngOnDestroy() {
    this.popups.closed(this.close);
  }
}

/** On every screen: Back with a pop-up open closes it and stays. */
export const popupGuard: CanDeactivateFn<unknown> = () => {
  const back = inject(Router).getCurrentNavigation()?.trigger === 'popstate';
  return !(back && inject(PopupService).dismissTop());
};

/**
 * Makes the phone's Back button go to the previous step of a multi-step screen instead of leaving it.
 * `previous(current)` is the step before the current one, or null on the first step (Back then leaves, as usual).
 * Call it in the screen's constructor or field initializers.
 */
export function backThroughSteps<T>(step: WritableSignal<T>, previous: (current: T) => T | null) {
  const popups = inject(PopupService);
  const goBack = () => {
    const before = previous(step());
    if (before !== null) step.set(before);
  };
  effect(() => {
    const canGoBack = previous(step()) !== null;
    untracked(() => (canGoBack ? popups.open(goBack, { lock: false }) : popups.closed(goBack)));
  });
  inject(DestroyRef).onDestroy(() => popups.closed(goBack));
}
