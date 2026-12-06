import { TiltDirective } from '../../shared/ui/tilt.directive';
import { BackdropComponent } from '../../shared/ui/backdrop.component';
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
  imports: [RouterLink, TPipe, AvatarComponent, IconComponent, SkeletonComponent, InfoButtonComponent, BackdropComponent, TiltDirective],
  template: `
    <div class="page">
      <app-backdrop />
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
        <div appTilt class="relative overflow-hidden rounded-3xl p-5 text-white"
             style="background: radial-gradient(120% 60% at 50% 0%, #1f6a4b 0%, #13201c 45%, #0b1110 100%); border: 2px solid rgba(212,173,85,.5); color: #f2ecdc">
          <div class="text-center">
            <div class="text-[11px] font-black uppercase tracking-[0.22em]" style="color: #d4ad55">{{ groupName() }}</div>
            <div class="display mt-1 text-3xl uppercase">{{ 'awards.heading' | t }}</div>
            <div class="text-xs font-semibold opacity-80">{{ ('awards.' + d.period) | t }} · {{ 'awards.matches' | t: { n: d.totalMatches } }}</div>
          </div>
          @for (list of lists(); track list.title) {
            <div class="mt-4 rounded-2xl p-3" style="background: rgba(255,255,255,.07)">
              <div class="mb-2 text-xs font-black uppercase tracking-wider" style="color: #d4ad55">{{ list.title | t }}</div>
              @for (row of list.rows; track row.playerId; let i = $index) {
                @let p = d.players[row.playerId];
                <div class="flex items-center gap-3 py-1.5">
                  <span class="w-5 text-center text-sm font-black" [style.color]="i === 0 ? '#d4ad55' : '#9fb1a8'">{{ i + 1 }}</span>
                  <app-avatar [url]="p?.avatarUrl" [name]="p?.name || ''" [size]="i === 0 ? 2.75 : 2" />
                  <span class="min-w-0 flex-1 truncate font-bold" [class.text-lg]="i === 0">{{ p?.name }}</span>
                  <span class="font-black num" [class.text-xl]="i === 0">{{ list.attendance ? ('awards.ofMatches' | t: { n: row.value, total: d.totalMatches }) : row.value }}</span>
                </div>
              } @empty {
                <p class="text-sm opacity-70">{{ 'awards.none' | t }}</p>
              }
            </div>
          }
          <!-- Best duo: the pair with the best win rate after 5+ matches together. -->
          <div class="mt-4 rounded-2xl p-3" style="background: rgba(255,255,255,.07)">
            <div class="mb-2 text-xs font-black uppercase tracking-wider" style="color: #d4ad55">{{ 'awards.duo' | t }}</div>
            @if (d.duo; as duo) {
              <div class="flex items-center gap-3">
                <div class="flex -space-x-3 rtl:space-x-reverse">
                  @for (pid of duo.players; track pid) { <app-avatar class="rounded-full ring-2 ring-[#13201c]" [url]="d.players[pid]?.avatarUrl" [name]="d.players[pid]?.name || ''" [size]="2.75" /> }
                </div>
                <div class="min-w-0 flex-1">
                  <div class="truncate font-bold">{{ duoNames(duo.players) }}</div>
                  <div class="text-xs opacity-80">{{ 'awards.duoRecord' | t: { w: duo.wins, n: duo.together } }}</div>
                </div>
              </div>
            } @else {
              <p class="text-sm opacity-70">{{ 'awards.duoNone' | t }}</p>
            }
          </div>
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

  duoNames = (ids: string[]) => ids.map(id => { const p = this.shown()?.players[id]; return p ? publicName(p) : '?'; }).join(' & ');

  async load() {
    const period = this.period();
    const saved = this.api.cached.leaders(period);
    if (this.api.showNow(saved)) this.loaded.set(saved.data);
    try {
      const fresh = await this.api.leaders(period);
      if (this.period() === period) this.loaded.set(fresh);
    } catch (err) {
      if (saved) this.loaded.set(saved.data); else this.ui.error(err);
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
    if (d.duo) sections.push(`${this.i18n.t('awards.duo')}\n${this.duoNames(d.duo.players)}: ${this.i18n.t('awards.duoRecord', { w: d.duo.wins, n: d.duo.together })}`);
    const heading = this.i18n.t('awards.shareText', { group: this.groupName(), period: this.i18n.t('awards.' + d.period) });
    await this.ui.share([heading, ...sections].join('\n\n'));
  }
}
