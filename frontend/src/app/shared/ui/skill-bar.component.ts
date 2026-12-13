import { Rating10Pipe } from '../../core/rating.pipe';
import { ChangeDetectionStrategy, Component, ElementRef, inject, input, model, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { AvatarComponent } from './avatar.component';

/** Nobody is at zero and nobody is at 99. */
export const BAR_MIN = 25;
export const BAR_MAX = 95;

/** The best player of a skill, drawn on the bar as a small photo on a gold line. */
export interface BarMarker { value: number; name: string; avatarUrl: string | null }

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One skill as a bar to drag. It fills up like liquid when it appears; while you drag it changes colour the
 * closer it gets to the best player (red, amber, green), sparks follow your finger and it ticks on a phone;
 * passing the best player's line flashes, and on release it settles with a bounce.
 * The value shows on the 0-10 scale beside it.
 */
@Component({
  selector: 'app-skill-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Rating10Pipe, AvatarComponent],
  host: { class: 'block' },
  template: `
    @if (showValue()) {
      <div class="mb-0.5 text-end text-xs font-black num" dir="ltr" aria-hidden="true">{{ value() | r10 }}</div>
    }
    <div class="sbar" dir="ltr" [class.tight]="!showValue()" [class.dragging]="dragging()" [class.flash]="flash()" [class.has-marker]="!!marker()"
         [style.--v]="fraction(value())" [style.--s]="start() === null ? null : fraction(start()!)"
         [style.--m]="marker() ? fraction(marker()!.value) : null" [style.--hue]="hue()" [style.--i]="index()">
      <div #track class="sbar-track" role="slider" tabindex="0"
           [attr.aria-label]="label()" [attr.aria-valuemin]="min" [attr.aria-valuemax]="max" [attr.aria-valuenow]="value()" [attr.aria-valuetext]="(value() | r10) + ', ' + closeness()"
           (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)" (keydown)="key($event)">
        <div class="sbar-fill"><span class="sbar-wave"></span></div>
        @if (marker()) { <span class="sbar-mline"></span> }
        @if (moved()) { <span class="sbar-start"></span> }
        <span class="sbar-thumb"></span>
        @for (s of sparks(); track s.id) { <i class="sbar-spark" [style.left.%]="s.x" [style.--dx.px]="s.dx" [style.--dy.px]="s.dy"></i> }
      </div>
      @if (marker(); as m) {
        <span class="sbar-marker" [attr.title]="m.name"><span class="sbar-marker-photo"><app-avatar [url]="m.avatarUrl" [name]="m.name" [size]="1.35" /></span></span>
      }
    </div>`
})
export class SkillBarComponent {
  private i18n = inject(I18n);
  private track = viewChild.required<ElementRef<HTMLElement>>('track');
  readonly min = BAR_MIN;
  readonly max = BAR_MAX;

  value = model.required<number>();
  /** Where the bar started (a ghost tick shows it once you move away). */
  start = input<number | null>(null);
  marker = input<BarMarker | null>(null);
  /** False when the screen shows the number itself (beside the skill's name), so the bar needs no row for it. */
  showValue = input(true);
  label = input('');
  /** Position in the list: bars fill one after another. */
  index = input(0);

  dragging = signal(false);
  flash = signal(false);
  sparks = signal<{ id: number; x: number; dx: number; dy: number }[]>([]);
  private nextId = 0;
  private lastSpark = 0;
  private lastTick = -1;

  fraction = (v: number) => (clamp(v, BAR_MIN, BAR_MAX) - BAR_MIN) / (BAR_MAX - BAR_MIN);
  moved = () => this.start() !== null && Math.abs(this.value() - this.start()!) >= 2;

  /** 8 (red) to 138 (green): how close the bar is to the best player. */
  hue = () => {
    const best = this.marker()?.value ?? 90;
    return Math.round(8 + clamp((this.value() - BAR_MIN) / Math.max(1, best - BAR_MIN), 0, 1) * 130);
  };

  /** What a screen reader says instead of a number. */
  closeness = () => {
    const best = this.marker()?.value ?? 90;
    const r = (this.value() - BAR_MIN) / Math.max(1, best - BAR_MIN);
    return this.i18n.t(r >= 0.97 ? 'rate.barTop' : r >= 0.7 ? 'rate.barHigh' : r >= 0.4 ? 'rate.barMid' : 'rate.barLow');
  };

  down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Keeps following the finger even when it slides off the bar.
    try { this.track().nativeElement.setPointerCapture(e.pointerId); } catch { /* not capturable: it still works while over the bar */ }
    this.dragging.set(true);
    this.fromPointer(e);
  }
  move(e: PointerEvent) { if (this.dragging()) this.fromPointer(e); }
  up(e: PointerEvent) {
    if (!this.dragging()) return;
    this.dragging.set(false);
    try { this.track().nativeElement.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  }

  key(e: KeyboardEvent) {
    const step = e.shiftKey ? 5 : 1;
    const to = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? this.value() + step
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? this.value() - step
      : e.key === 'PageUp' ? this.value() + 10 : e.key === 'PageDown' ? this.value() - 10
      : e.key === 'Home' ? BAR_MIN : e.key === 'End' ? BAR_MAX : null;
    if (to === null) return;
    e.preventDefault();
    this.apply(to);
  }

  private fromPointer(e: PointerEvent) {
    const r = this.track().nativeElement.getBoundingClientRect();
    this.apply(BAR_MIN + ((e.clientX - r.left) / r.width) * (BAR_MAX - BAR_MIN));
  }

  private apply(raw: number) {
    const v = clamp(Math.round(raw), BAR_MIN, BAR_MAX);
    const prev = this.value();
    if (v === prev) return;
    this.value.set(v);
    // Passing the best player's line: the marker pops and the bar lights up.
    const best = this.marker()?.value;
    if (best !== undefined && (prev - best) * (v - best) < 0) {
      this.flash.set(false);
      requestAnimationFrame(() => this.flash.set(true));
      setTimeout(() => this.flash.set(false), 600);
      this.buzz(14);
    }
    const tick = Math.floor(v / 5);
    if (tick !== this.lastTick) { this.lastTick = tick; this.buzz(3); }
    if (this.dragging()) this.spark(v);
  }

  private buzz(ms: number) { try { navigator.vibrate?.(ms); } catch { /* no vibration */ } }

  /** A few small bright dots fly off the thumb as it moves. */
  private spark(v: number) {
    const now = performance.now();
    if (still() || now - this.lastSpark < 45) return;
    this.lastSpark = now;
    const id = this.nextId++;
    this.sparks.update(list => [...list.slice(-7), { id, x: this.fraction(v) * 100, dx: (Math.random() - 0.5) * 26, dy: -(10 + Math.random() * 18) }]);
    setTimeout(() => this.sparks.update(list => list.filter(s => s.id !== id)), 700);
  }
}
