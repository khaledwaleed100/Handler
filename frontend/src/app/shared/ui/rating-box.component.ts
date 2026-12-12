import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { rating10 } from '../../core/rating.pipe';

/**
 * A player's rating the way football apps show it: a coloured box with 0-10 to one decimal.
 * 8.0 and up is blue, 7.0 green, 6.0 amber, under 6.0 orange (nothing red: nobody is "bad").
 * A dash when the rating is hidden.
 */
@Component({
  selector: 'app-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `<span [class]="'rbox rbox-' + size() + ' ' + band()" dir="ltr" role="img" [attr.aria-label]="label()">{{ text() }}</span>`
})
export class RatingBoxComponent {
  private i18n = inject(I18n);
  /** The stored 1-99 value; undefined when the viewer may not see it. */
  value = input<number | null | undefined>();
  size = input<'sm' | 'md' | 'lg'>('md');

  text = computed(() => rating10(this.value()));
  band = computed(() => {
    const v = this.value();
    if (v === null || v === undefined) return 'rbox-none';
    // Judged on the number as shown, so 6.96 reads "7.0" and is green.
    const shown = Number(rating10(v));
    return shown >= 8 ? 'rbox-top' : shown >= 7 ? 'rbox-good' : shown >= 6 ? 'rbox-fair' : 'rbox-low';
  });
  label = computed(() => this.value() === null || this.value() === undefined ? this.i18n.t('card.ratingHidden') : this.i18n.t('card.rating') + ' ' + this.text());
}
