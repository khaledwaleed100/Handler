import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { CREST_SECTIONS, TIER_COLOURS, sectionTier } from '../../core/medals';
import { EarnedBadge } from '../../core/models';

/**
 * A player's crest: one shield in six parts (attacking, winning, defending, commitment, team spirit,
 * form). Each part takes the colour of the best medal earned there, so the whole crest reads as the
 * player's own combination.
 */
@Component({
  selector: 'app-crest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block shrink-0' },
  template: `
    <svg class="crest" viewBox="0 0 48 56" role="img" [attr.aria-label]="label()" [style.width.rem]="size()" [style.height.rem]="size() * 56 / 48">
      <defs><clipPath [attr.id]="clip"><path d="M24 2 45 9v18c0 14-9 22.5-21 27C12 49.500 3 41 3 27V9z" /></clipPath></defs>
      <g [attr.clip-path]="'url(#' + clip + ')'">
        @for (part of parts(); track part.id) {
          <rect [attr.x]="part.x" [attr.y]="part.y" width="21" height="17.4" [attr.fill]="part.fill" />
        }
        <path d="M24 0v56M0 19.4h48M0 36.8h48" fill="none" stroke="var(--bg-elev)" stroke-width="1.4" />
      </g>
      <path d="M24 2 45 9v18c0 14-9 22.5-21 27C12 49.500 3 41 3 27V9z" fill="none" stroke="var(--text)" stroke-opacity=".35" stroke-width="1.6" />
    </svg>`
})
export class CrestComponent {
  private static next = 0;
  private i18n = inject(I18n);
  earned = input<EarnedBadge[] | undefined>([]);
  /** Width in rem. */
  size = input(2.5);
  readonly clip = `crest-${CrestComponent.next++}`;

  parts = computed(() => CREST_SECTIONS.map((s, i) => {
    const tier = sectionTier(this.earned(), s.keys);
    return { id: s.id, tier, x: 3 + (i % 2) * 21, y: 2 + Math.floor(i / 2) * 17.4, fill: TIER_COLOURS[tier] };
  }));
  label = computed(() => this.i18n.t('earned.crest') + ': ' + (this.parts().filter(p => p.tier)
    .map(p => `${this.i18n.t('earned.section.' + p.id)} ${this.i18n.t('earned.tier' + p.tier)}`).join(', ') || this.i18n.t('earned.notYet')));
}
