import { DestroyRef, Directive, ElementRef, NgZone, inject, input } from '@angular/core';

const MAX_DEG = 8;

/**
 * Big cards lean towards the pointer: a mouse hovering, or a finger dragging sideways (an up/down
 * swipe still scrolls the page, and the card settles back). Off with "reduce motion".
 * Usage: <div class="card" appTilt>, or [appTilt]="false" to switch it off for one card.
 */
@Directive({ selector: '[appTilt]', host: { class: 'tilt' } })
export class TiltDirective {
  enabled = input(true, { alias: 'appTilt', transform: (v: boolean | '') => v !== false });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const lean = (e: PointerEvent) => {
      // A finger only tilts while it's down; a mouse tilts while hovering.
      if (!this.enabled() || (e.pointerType !== 'mouse' && e.buttons === 0)) return;
      const box = el.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width - 0.5;
      const y = (e.clientY - box.top) / box.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.classList.add('tilting');
        el.style.transform = `perspective(800px) rotateX(${(-y * MAX_DEG * 2).toFixed(2)}deg) rotateY(${(x * MAX_DEG * 2).toFixed(2)}deg)`;
        el.style.setProperty('--glare-x', `${((x + 0.5) * 100).toFixed(0)}%`);
        el.style.setProperty('--glare-y', `${((y + 0.5) * 100).toFixed(0)}%`);
      });
    };
    const settle = () => {
      cancelAnimationFrame(frame);
      el.classList.remove('tilting');
      el.style.transform = '';
    };
    inject(NgZone).runOutsideAngular(() => {
      el.addEventListener('pointermove', lean, { passive: true });
      el.addEventListener('pointerdown', lean, { passive: true });
      for (const end of ['pointerleave', 'pointerup', 'pointercancel']) el.addEventListener(end, settle);
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', lean);
      el.removeEventListener('pointerdown', lean);
      for (const end of ['pointerleave', 'pointerup', 'pointercancel']) el.removeEventListener(end, settle);
    });
  }
}
