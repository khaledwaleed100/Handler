import { DestroyRef, Directive, Injectable, OnDestroy, WritableSignal, effect, inject, output, untracked } from '@angular/core';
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

/** Put on every pop-up's backdrop: `<div class="sheet-backdrop" appSheet (dismiss)="close()">`. */
@Directive({ selector: '[appSheet]' })
export class SheetDirective implements OnDestroy {
  private popups = inject(PopupService);
  dismiss = output<void>();
  private readonly close = () => this.dismiss.emit();

  constructor() {
    this.popups.open(this.close);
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
