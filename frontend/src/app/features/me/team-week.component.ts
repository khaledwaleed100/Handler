import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { TeamOfWeek } from '../../core/models';
import { LiveService } from '../../core/services/live.service';
import { shareCard } from '../../core/share-card';
import { Ui } from '../../core/ui.service';
import { publicName } from '../../core/util';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { AccordionPlayer, TeamAccordionComponent } from '../../shared/ui/team-accordion.component';

/**
 * Team of the Week: the five players with the highest rating after their matches this week, as
 * photo columns. Tap (or hover) a column to open that player. It updates by itself while the week
 * runs, and "History" shows the teams of weeks that are over.
 */
@Component({
  selector: 'app-team-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IconComponent, SkeletonComponent, TeamAccordionComponent],
  template: `
    @if (data(); as d) {
      <div class="seg mb-3">
        <button [class.on]="tab() === 'now'" (click)="show('now')">{{ 'poll.tabNow' | t }}</button>
        <button [class.on]="tab() === 'history'" (click)="show('history')">{{ 'poll.tabHistory' | t }}</button>
      </div>

      @if (tab() === 'history') {
        @if (!weeks().length) {
          <p class="card card-pad text-center text-sm muted">{{ 'poll.noHistory' | t }}</p>
        } @else {
          <div class="mb-3 flex flex-wrap gap-2">
            @for (w of weeks(); track w) {
              <button type="button" class="chip" [class.chip-primary]="picked() === w" (click)="pick(w)">{{ weekLabel(w) }}</button>
            }
          </div>
        }
      }

      @if (d.hidden) {
        <p class="card card-pad text-center text-sm muted">{{ 'poll.hiddenRatings' | t }}</p>
      } @else if (tab() === 'history' && !picked()) {
        <!-- choose a week above -->
      } @else if (!d.players.length) {
        <p class="card card-pad text-center text-sm muted">{{ (d.live ? 'poll.emptyWeek' : 'poll.notYet') | t }}</p>
      } @else {
        <div #card class="team-card">
          <div class="mb-3 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="display truncate text-xl">{{ 'poll.team' | t }}</div>
              <div class="text-xs font-semibold muted">{{ weekLabel(d.week) }}</div>
            </div>
            @if (d.live) { <span class="chip chip-primary"><span class="live-dot"></span> {{ 'poll.liveChip' | t }}</span> }
            @else if (d.final) { <span class="chip">{{ 'poll.finalChip' | t }}</span> }
            @else { <span class="chip chip-warn">{{ 'poll.settling' | t }}</span> }
          </div>
          <app-team-accordion [players]="accordion()" />
        </div>
        <p class="hint">{{ 'poll.autoPicked' | t }}. {{ 'poll.tapHint' | t }}</p>
        <button class="btn btn-soft btn-block mt-3" (click)="share()"><app-icon name="share" [size]="18" /> {{ 'poll.shareCard' | t }}</button>
      }
    } @else {
      <app-skeleton kind="rows" [count]="3" [failed]="failed()" (retry)="load()" />
    }`
})
export class TeamWeekComponent implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);
  private card = viewChild<ElementRef<HTMLElement>>('card');

  tab = signal<'now' | 'history'>('now');
  /** The saved week chosen in History (null: none yet). */
  picked = signal<string | null>(null);
  private current = signal<TeamOfWeek | null>(null);
  private past = signal<TeamOfWeek | null>(null);
  /** What is on screen: this week, or the week chosen in History. */
  data = computed(() => (this.tab() === 'history' && this.picked() ? this.past() ?? this.current() : this.current()));
  weeks = computed(() => this.current()?.weeks ?? []);
  accordion = computed<AccordionPlayer[]>(() => (this.data()?.players ?? []).map(p => ({
    _id: p._id, name: p.name, avatarUrl: p.avatarUrl, position: p.position, matches: p.period?.matches ?? 0, goals: p.period?.goals ?? 0
  })));

  constructor() {
    // A result or a finished rating round changes the team: reload by itself while this screen is open.
    inject(LiveService).on(['matches', 'players'], () => this.load());
  }

  ngOnInit() { this.load(); }

  failed = signal(false);

  async load() {
    this.failed.set(false);
    try {
      this.current.set(await this.api.teamOfWeek());
      const week = this.picked();
      if (week) this.past.set(await this.api.teamOfWeek(week));
    } catch (err) { this.ui.error(err); this.failed.set(!this.current()); }
  }

  show(tab: 'now' | 'history') {
    this.tab.set(tab);
    if (tab === 'history' && !this.picked() && this.weeks().length) this.pick(this.weeks()[0]);
  }

  async pick(week: string) {
    this.picked.set(week);
    this.past.set(null);
    try { this.past.set(await this.api.teamOfWeek(week)); } catch (err) { this.ui.error(err); }
  }

  /** "5 Dec – 11 Dec" for the week that starts on that Saturday. */
  weekLabel(week: string) {
    const from = new Date(`${week}T12:00:00`);
    const to = new Date(+from + 6 * 24 * 3600 * 1000);
    const fmt = (d: Date) => this.i18n.date(d, { day: 'numeric', month: 'short' });
    return this.i18n.t('poll.weekDates', { from: fmt(from), to: fmt(to) });
  }

  async share() {
    const d = this.data();
    if (!d) return;
    const names = d.players.map(p => publicName(p)).join(', ');
    await shareCard(this.card()?.nativeElement ?? null, 'team-of-the-week.png', this.i18n.t('poll.teamText', { title: this.i18n.t('poll.team'), names }), this.ui, this.i18n);
  }
}
