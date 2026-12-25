import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { I18n } from '../../core/i18n/i18n.service';
import { stillPlease } from '../../core/motion';
import { rating10 } from '../../core/rating.pipe';

/**
 * A player's rating the way football apps show it: a coloured box with 0-10 to one decimal.
 * 8.0 and up is blue, 7.0 green, 6.0 amber, under 6.0 orange (nothing red: nobody is "bad").
 * A dash when that player's rating is hidden; nothing at all when you turned ratings off.
 *
 * With `remember` (your own card), a rating that went up since you last saw it rolls up from the
 * old number. A fall just shows: no drum roll for bad news.
 */
@Component({
  selector: 'app-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `@if (auth.ratingsOn() || value() !== undefined) { <span [class]="'rbox rbox-' + size() + ' ' + band()" [class.rbox-rise]="rolling() !== null" dir="ltr" role="img" [attr.aria-label]="label()">{{ text() }}</span> }`
})
export class RatingBoxComponent {
  auth = inject(AuthService);
  private i18n = inject(I18n);
  /** The stored 1-99 value; undefined when the viewer may not see it. */
  value = input<number | null | undefined>();
  size = input<'sm' | 'md' | 'lg'>('md');
  /** Whose rating this is, to compare with last time. */
  remember = input<string | null | undefined>(null);
  /** The number on the way up, while it rolls. */
  rolling = signal<number | null>(null);
  private frame = 0;

  private showing = computed(() => this.rolling() ?? this.value());
  text = computed(() => rating10(this.showing()));
  band = computed(() => {
    const v = this.showing();
    if (v === null || v === undefined) return 'rbox-none';
    // Judged on the number as shown, so 6.96 reads "7.0" and is green.
    const shown = Number(rating10(v));
    return shown >= 8 ? 'rbox-top' : shown >= 7 ? 'rbox-good' : shown >= 6 ? 'rbox-fair' : 'rbox-low';
  });
  label = computed(() => this.value() === null || this.value() === undefined ? this.i18n.t('card.ratingHidden') : this.i18n.t('card.rating') + ' ' + rating10(this.value()));

  constructor() {
    effect(() => {
      const who = this.remember();
      const value = this.value();
      if (!who || value === null || value === undefined) return;
      untracked(() => {
        let before: number;
        try {
          before = Number(localStorage.getItem('rating:' + who));
          localStorage.setItem('rating:' + who, String(value));
        } catch { return; }
        if (before && before < value && !stillPlease()) this.roll(before, value);
      });
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private roll(from: number, to: number) {
    cancelAnimationFrame(this.frame);
    this.rolling.set(from);
    const wait = 500; // let the card arrive first
    const start = performance.now() + wait;
    const step = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - start) / 1300));
      this.rolling.set(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) this.frame = requestAnimationFrame(step);
      else this.rolling.set(null);
    };
    this.frame = requestAnimationFrame(step);
  }
}
