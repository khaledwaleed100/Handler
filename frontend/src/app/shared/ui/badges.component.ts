import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { BADGE_KEYS, BadgeKey, EarnedBadge } from '../../core/models';
import { IconComponent } from './icon.component';
import { HintService } from './hint-sheet.component';

const ICON: Record<BadgeKey, string> = {
  goals: 'ball', braces: 'ball', hatTrick: 'ball', topScorer: 'flag', wins: 'trophy', winRun: 'trophy', unbeaten: 'shield',
  cleanSheet: 'lock', keeperMatches: 'lock', matches: 'calendar', streak: 'flame', fullMonth: 'check', onTime: 'clock',
  duo: 'users', kudos: 'star', quick: 'clock', paid: 'check', potm: 'star', rated7: 'flame'
};

/**
 * Medals, the parts of the crest: bronze up to legend. Just the medal and its number;
 * tapping one opens what it is and how it's earned.
 *   chips: the earned ones in a row (profiles)
 *   all:   every medal, the ones not earned yet greyed out (your own page)
 */
@Component({
  selector: 'app-badges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <div [class]="mode() === 'all' ? 'stagger badge-grid' : 'flex flex-wrap gap-2'">
      @for (row of rows(); track row.key) {
        <button type="button" class="medal-btn" [class.rise]="mode() === 'all'" [class.badge-off]="!row.b?.tier"
                [attr.aria-label]="name(row.key)" (click)="open(row.key, row.b)">
          <span [class]="'medal ' + (mode() === 'all' ? 'medal-lg' : 'medal-md') + ' m' + (row.b?.tier || 0)">
            <app-icon [name]="icon[row.key]" [size]="mode() === 'all' ? 20 : 15" />
          </span>
          @if (row.b?.tier && row.b!.n > 1) { <span class="medal-count num">{{ row.b!.n }}</span> }
        </button>
      }
    </div>`
})
export class BadgesComponent {
  private i18n = inject(I18n);
  private hints = inject(HintService);
  earned = input<EarnedBadge[] | undefined>([]);
  mode = input<'chips' | 'all'>('chips');

  readonly icon = ICON;
  rows = computed(() => {
    const mine = new Map((this.earned() || []).map(b => [b.key, b]));
    if (this.mode() === 'chips') return (this.earned() || []).map(b => ({ key: b.key, b: b as EarnedBadge | undefined }));
    // Earned first (gold before bronze), then the rest in their usual order.
    return BADGE_KEYS.map(key => ({ key, b: mine.get(key) }))
      .sort((x, y) => (y.b?.tier || 0) - (x.b?.tier || 0) || BADGE_KEYS.indexOf(x.key) - BADGE_KEYS.indexOf(y.key));
  });

  name = (key: BadgeKey) => this.i18n.t('earned.' + key);

  open(key: BadgeKey, b: EarnedBadge | undefined) {
    const tier = b?.tier || 0;
    const progress = b?.next ? ` · ${b.n}/${b.next}` : b ? ` · ${b.n}` : '';
    this.hints.show({
      icon: ICON[key], medal: tier, title: this.name(key),
      sub: (tier ? this.i18n.t('earned.tier' + tier) : this.i18n.t('earned.notYet')) + progress,
      label: this.i18n.t('earned.how'), text: this.i18n.t('earned.' + key + 'Hint')
    });
  }
}
