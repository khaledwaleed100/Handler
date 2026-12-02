import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { AwardPeriod, LeaderRow, Leaders } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { publicName } from '../../core/util';
import { LiveService } from '../../core/services/live.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

/**
 * Season awards: top scorers, Player of the Match wins and attendance, shared as a message.
 */
@Component({
  selector: 'app-awards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, AvatarComponent, IconComponent, SkeletonComponent, InfoButtonComponent],
  template: `
    <div class="page">
      <header class="mb-4 flex items-center gap-2">
        <a routerLink="/squad" class="icon-btn" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <h1 class="page-title min-w-0 flex-1 truncate">{{ 'awards.heading' | t }}</h1>
        <app-info topic="awards" />
      </header>

      <div class="seg mb-4">
        @for (p of periods; track p) {
          <button [class.on]="period() === p" (click)="choose(p)">{{ ('awards.' + p) | t }}</button>
        }
      </div>

      @if (!shown()) {
        <app-skeleton kind="rows" [count]="6" />
      } @else if (!shown()!.totalMatches) {
        <p class="card card-pad text-center muted">{{ 'awards.empty' | t }}</p>
      } @else {
        @let d = shown()!;
        <div class="relative overflow-hidden rounded-3xl p-5 text-white"
             style="background: radial-gradient(120% 60% at 50% 0%, #4c3a8f 0%, #1d1846 45%, #0a0a1c 100%); border: 2px solid rgba(203,213,225,.45)">
          <div class="text-center">
            <div class="text-[11px] font-black uppercase tracking-[0.22em]" style="color: #c4b5fd">{{ groupName() }}</div>
            <div class="mt-1 text-2xl font-black">🏆 {{ 'awards.heading' | t }}</div>
            <div class="text-xs font-semibold opacity-80">{{ ('awards.' + d.period) | t }} · {{ 'awards.matches' | t: { n: d.totalMatches } }}</div>
          </div>
          @for (list of lists(); track list.title) {
            <div class="mt-4 rounded-2xl p-3" style="background: rgba(255,255,255,.07)">
              <div class="mb-2 text-xs font-black uppercase tracking-wider" style="color: #cbd5e1">{{ list.icon }} {{ list.title | t }}</div>
              @for (row of list.rows; track row.playerId; let i = $index) {
                @let p = d.players[row.playerId];
                <div class="flex items-center gap-3 py-1.5">
                  <span class="w-5 text-center text-sm font-black" [style.color]="i === 0 ? '#fcd34d' : '#94a3b8'">{{ i + 1 }}</span>
                  <app-avatar [url]="p?.avatarUrl" [name]="p?.name || ''" [size]="i === 0 ? 2.75 : 2" />
                  <span class="min-w-0 flex-1 truncate font-bold" [class.text-lg]="i === 0">{{ p?.name }}</span>
                  <span class="font-black num" [class.text-xl]="i === 0">{{ list.attendance ? ('awards.ofMatches' | t: { n: row.value, total: d.totalMatches }) : row.value }}</span>
                </div>
              } @empty {
                <p class="text-sm opacity-70">{{ 'awards.none' | t }}</p>
              }
            </div>
          }
        </div>
        <button class="btn btn-soft btn-block mt-3" (click)="share()">
          <app-icon name="share" [size]="18" /> {{ 'awards.share' | t }}
        </button>
      }
    </div>`
})
export class AwardsPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);
  readonly periods: AwardPeriod[] = ['month', 'season', 'all'];
  period = signal<AwardPeriod>('season');
  private loaded = signal<Leaders | null>(null);
  /** Only the figures for the period that is selected. */
  shown = computed(() => (this.loaded()?.period === this.period() ? this.loaded() : null));
  groupName = signal('');

  lists = computed(() => {
    const d = this.shown();
    const list = (title: string, icon: string, rows: LeaderRow[], attendance = false) => ({ title, icon, rows: rows.slice(0, 3), attendance });
    return d ? [
      list('awards.scorers', '⚽', d.scorers),
      list('awards.mvps', '🏅', d.mvps),
      list('awards.attendance', '📅', d.attendance, true)
    ] : [];
  });

  constructor() {
    inject(LiveService).on(['matches', 'players'], () => this.load());
  }

  ngOnInit() {
    this.api.settings().then(s => this.groupName.set(s.groupName)).catch(() => {});
    this.load();
  }

  choose(p: AwardPeriod) {
    this.period.set(p);
    this.load();
  }

  async load() {
    try {
      this.loaded.set(await this.api.leaders(this.period()));
    } catch (err) {
      this.ui.error(err);
    }
  }

  /** The table goes to the group as a message (the other awards are shared as pictures). */
  async share() {
    const d = this.shown();
    if (!d) return;
    const sections = this.lists().filter(list => list.rows.length).map(list => {
      const rows = list.rows.map((row, i) => {
        const p = d.players[row.playerId];
        const value = list.attendance ? this.i18n.t('awards.ofMatches', { n: row.value, total: d.totalMatches }) : row.value;
        return `${i + 1}. ${p ? publicName(p) : '?'}: ${value}`;
      });
      return [`${list.icon} ${this.i18n.t(list.title)}`, ...rows].join('\n');
    });
    const heading = this.i18n.t('awards.shareText', { group: this.groupName(), period: this.i18n.t('awards.' + d.period) });
    await this.ui.share([heading, ...sections].join('\n\n'));
  }
}
