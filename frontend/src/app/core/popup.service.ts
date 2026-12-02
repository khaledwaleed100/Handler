import { Directive, Injectable, OnDestroy, inject, output } from '@angular/core';
import { CanDeactivateFn, Router } from '@angular/router';

/** Angular numbers history entries from here. */
const FIRST_PAGE = 0;

/**
 * Open pop-ups (sheets and confirmations). While one is open the page behind can't scroll,
 * and the phone's Back button closes the pop-up instead of leaving the screen.
 */
@Injectable({ providedIn: 'root' })
export class PopupService {
  private stack: (() => void)[] = [];
  private scrolled = 0;
  /** The pop-up was opened on an extra history entry (see keepBack). */
  private buffered = false;

  constructor() {
    window.addEventListener('popstate', () => {
      if (!this.buffered || !this.stack.length) return;
      this.buffered = false;
      const more = this.stack.length > 1;
      this.dismissTop();
      if (more) this.keepBack();
    });
  }

  open(close: () => void) {
    if (!this.stack.length) {
      this.lock();
      this.keepBack();
    }
    this.stack.push(close);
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
    const i = this.stack.lastIndexOf(close);
    if (i < 0) return;
    this.stack.splice(i, 1);
    if (!this.stack.length) this.unlock();
  }

  /** Closes the newest pop-up. False when none is open. */
  dismissTop(): boolean {
    const top = this.stack[this.stack.length - 1];
    top?.();
    return !!top;
  }

  // Pinning the body is the only way that also holds on iPhone.
  private lock() {
    this.scrolled = window.scrollY;
    Object.assign(document.body.style, { position: 'fixed', top: `-${this.scrolled}px`, left: '0', right: '0' });
  }

  private unlock() {
    Object.assign(document.body.style, { position: '', top: '', left: '', right: '' });
    const y = this.scrolled;
    const path = location.pathname;
    window.scrollTo(0, y);
    // Closing with Back: the browser then moves the page itself, so put it back where it was.
    const stay = () => { if (!this.stack.length && window.scrollY !== y) window.scrollTo(0, y); };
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
