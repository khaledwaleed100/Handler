import { DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';

/**
 * Says so once its element has really been on screen: at least half of it, for a moment, in a tab
 * that is being looked at. `<div (seenWhenVisible)="markSeen()">`. A quick scroll past doesn't count,
 * and a screen opened in a background tab counts from the moment the tab is looked at.
 */
@Directive({ selector: '[seenWhenVisible]' })
export class SeenWhenVisibleDirective {
  seen = output<void>({ alias: 'seenWhenVisible' });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (typeof IntersectionObserver === 'undefined') {
      queueMicrotask(() => this.seen.emit());
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inView = false;
    let done = false;
    // On screen and the tab is being looked at: start the clock; otherwise stop it.
    const check = () => {
      clearTimeout(timer);
      if (done || !inView || document.visibilityState !== 'visible') return;
      timer = setTimeout(() => { done = true; this.seen.emit(); stop(); }, 700);
    };
    const io = new IntersectionObserver(entries => { inView = entries.some(e => e.isIntersecting); check(); }, { threshold: 0.5 });
    const stop = () => { clearTimeout(timer); io.disconnect(); document.removeEventListener('visibilitychange', check); };
    io.observe(el);
    document.addEventListener('visibilitychange', check);
    inject(DestroyRef).onDestroy(stop);
  }
}
