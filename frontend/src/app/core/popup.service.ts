import { Directive, Injectable, OnDestroy, inject, output } from '@angular/core';
import { CanDeactivateFn, Router } from '@angular/router';

/**
 * Open pop-ups (sheets and confirmations). While one is open the page behind can't scroll,
 * and the phone's Back button closes the pop-up instead of leaving the screen.
 */
@Injectable({ providedIn: 'root' })
export class PopupService {
  private stack: (() => void)[] = [];
  private scrolled = 0;

  open(close: () => void) {
    if (!this.stack.length) this.lock();
    this.stack.push(close);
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
    window.scrollTo(0, this.scrolled);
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
