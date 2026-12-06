import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TPipe } from '../../core/i18n/i18n.service';
import { BADGE_KEYS, BadgeKey, EarnedBadge } from '../../core/models';
import { IconComponent } from './icon.component';

const ICON: Record<BadgeKey, string> = {
  goals: 'ball', hatTrick: 'ball', topScorer: 'flag', potm: 'star', totw: 'users', potw: 'trophy', potmo: 'trophy',
  matches: 'calendar', streak: 'flame', unbeaten: 'shield', fullMonth: 'check', cleanSheet: 'lock', duo: 'users', quick: 'clock'
};
/** Some badges read better with their number ("Goals 12"), the rest as times ("Hat-trick ×2"). */
const PLAIN_COUNT: BadgeKey[] = ['goals', 'matches', 'streak', 'unbeaten', 'duo'];

/**
 * Badges earned for good, as medals: bronze, silver or gold.
 *   chips: the earned ones in a row (profiles)
 *   all:   every badge, with the ones not earned yet faded and how to get them (your own page)
 */
@Component({
  selector: 'app-badges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IconComponent],
  template: `
    @if (mode() === 'chips') {
      <div class="flex flex-wrap gap-1.5">
        @for (b of earned(); track b.key) {
          <span class="medal-chip" [class]="'medal-chip m' + b.tier" [title]="('earned.' + b.key + 'Hint') | t">
            <span class="medal" [class]="'medal m' + b.tier"><app-icon [name]="icon[b.key]" [size]="11" /></span>
            {{ ('earned.' + b.key) | t }}<span class="num opacity-80">{{ count(b) }}</span>
          </span>
        }
      </div>
    } @else {
      <div class="stagger grid grid-cols-2 gap-2">
        @for (row of all(); track row.key) {
          <div class="card flex items-center gap-2.5 p-3 rise" [class.badge-off]="!row.b">
            <span class="medal medal-lg" [class]="'medal medal-lg m' + (row.b?.tier || 0)"><app-icon [name]="icon[row.key]" [size]="16" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-bold leading-tight">{{ ('earned.' + row.key) | t }}<span class="num ms-1 opacity-70">{{ row.b ? count(row.b) : '' }}</span></span>
              <span class="block text-[11px] leading-snug muted">{{ row.b ? (('earned.tier' + row.b.tier) | t) + ' · ' : '' }}{{ ('earned.' + row.key + 'Hint') | t }}</span>
            </span>
          </div>
        }
      </div>
    }`
})
export class BadgesComponent {
  earned = input<EarnedBadge[] | undefined>([]);
  mode = input<'chips' | 'all'>('chips');

  readonly icon = ICON;
  all = computed(() => {
    const mine = new Map((this.earned() || []).map(b => [b.key, b]));
    // Earned first (gold before bronze), then the rest in their usual order.
    return BADGE_KEYS.map(key => ({ key, b: mine.get(key) }))
      .sort((x, y) => (y.b?.tier || 0) - (x.b?.tier || 0) || BADGE_KEYS.indexOf(x.key) - BADGE_KEYS.indexOf(y.key));
  });
  count = (b: EarnedBadge) => (PLAIN_COUNT.includes(b.key) ? ` ${b.n}` : b.n > 1 ? ` ×${b.n}` : '');
}
