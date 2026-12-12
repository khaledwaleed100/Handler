import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { BADGE_KEYS, BadgeKey, EarnedBadge } from '../../core/models';
import { MedalCrestComponent } from './medal-crest.component';
import { HintService } from './hint-sheet.component';

/**
 * Badges as football crests, bronze up to legend; tapping one opens what it is and how it's earned.
 *   chips: the earned ones in a row (profiles)
 *   all:   every badge with its name and progress (your own page)
 */
@Component({
  selector: 'app-badges',
  // Chips join the row around them (give the host class="contents"); on its own the host is a wrapping row.
  host: { '[class.badge-chips]': "mode() === 'chips'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MedalCrestComponent],
  template: `
    <div [class]="mode() === 'all' ? 'stagger badge-grid' : 'contents'">
      @for (row of rows(); track row.key) {
        <button type="button" class="medal-btn" [class.medal-named]="mode() === 'all'" [class.rise]="mode() === 'all'"
                [attr.aria-label]="name(row.key) + ', ' + tierName(row.b?.tier || 0)" (click)="open(row.key, row.b)">
          <span class="relative inline-flex">
            <app-medal-crest [key]="row.key" [tier]="row.b?.tier || 0" [size]="mode() === 'all' ? 5 : 2.9" />
            @if (row.b?.tier && row.b!.n > 1) { <span class="medal-count num">{{ row.b!.n }}</span> }
          </span>
          @if (mode() === 'all') {
            <span class="medal-name">{{ name(row.key) }}</span>
            @if (row.b?.next) { <span class="medal-progress num" dir="ltr">{{ row.b!.n }}/{{ row.b!.next }}</span> }
          }
        </button>
      }
    </div>`
})
export class BadgesComponent {
  private i18n = inject(I18n);
  private hints = inject(HintService);
  earned = input<EarnedBadge[] | undefined>([]);
  mode = input<'chips' | 'all'>('chips');

  rows = computed(() => {
    const mine = new Map((this.earned() || []).map(b => [b.key, b]));
    if (this.mode() === 'chips') return (this.earned() || []).map(b => ({ key: b.key, b: b as EarnedBadge | undefined }));
    // Earned first (gold before bronze), then the rest in their usual order.
    return BADGE_KEYS.map(key => ({ key, b: mine.get(key) }))
      .sort((x, y) => (y.b?.tier || 0) - (x.b?.tier || 0) || BADGE_KEYS.indexOf(x.key) - BADGE_KEYS.indexOf(y.key));
  });

  name = (key: BadgeKey) => this.i18n.t('earned.' + key);
  tierName = (tier: number) => this.i18n.t(tier ? 'earned.tier' + tier : 'earned.notYet');

  open(key: BadgeKey, b: EarnedBadge | undefined) {
    const tier = b?.tier || 0;
    const progress = b?.next ? ` · ${b.n}/${b.next}` : b ? ` · ${b.n}` : '';
    this.hints.show({
      crest: key, icon: '', medal: tier, title: this.name(key),
      sub: this.tierName(tier) + progress,
      label: this.i18n.t('earned.how'), text: this.i18n.t('earned.' + key + 'Hint')
    });
  }
}
