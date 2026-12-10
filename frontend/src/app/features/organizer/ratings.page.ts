import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { ATTRIBUTES, MatchVotes, PlayerVotes, RatingChange, VoteFlag, VoteMatchList, VotePerson, VoteView } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { LiveService } from '../../core/services/live.service';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { CountUpDirective } from '../../shared/ui/count-up.directive';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

/**
 * Organizer: every vote by name (players are told he can see this), which ones to ignore, and a
 * recalculation that shows who would change before anything does. Nothing is deleted: ignoring marks
 * a vote, restoring clears it, and a recalculation replays all the stored votes, so every step can be undone.
 * Three views of the same data: the matches, the votes about one player (?player=), and a few that stand out.
 */
@Component({
  selector: 'app-ratings-admin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, NgTemplateOutlet, RouterLink, TPipe, IconComponent, AvatarComponent, SheetDirective, CountUpDirective, SkeletonComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <a class="icon-btn" [routerLink]="match() || player() || tab() ? '/organizer/ratings' : '/organizer'" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <h1 class="page-title">{{ title() }}</h1>
      </header>

      @if (overview(); as o) {
        <!-- You changed which votes count: the recalculation is one tap away. -->
        @if (o.dirty) {
          <div class="card card-pad mb-3 flex items-center gap-3 rise vote-dirty">
            <app-icon name="refresh" class="gold shrink-0" />
            <span class="min-w-0 flex-1 text-sm font-semibold">{{ 'votes.dirty' | t }}</span>
            <button type="button" class="btn btn-sm btn-primary shrink-0" (click)="openPreview()">{{ 'votes.recalc' | t }}</button>
          </div>
        }
      }

      @if (match()) {
        @if (matchData(); as d) {
          <div class="stagger flex flex-col gap-3">
            @for (g of d.raters; track g.rater._id) {
              <section class="card card-pad">
                <div class="mb-2 flex items-center gap-2">
                  <app-avatar [url]="g.rater.avatarUrl" [name]="g.rater.name" [size]="2" />
                  <span class="min-w-0 flex-1 truncate font-black">{{ g.rater.name }}</span>
                  <span class="text-xs muted">{{ 'votes.nVotes' | t: { n: g.votes.length } }}</span>
                </div>
                <div class="flex flex-col gap-2">
                  @for (v of g.votes; track v._id) {
                    <ng-container *ngTemplateOutlet="vote; context: { v: v, who: v.ratee }" />
                  }
                </div>
              </section>
            } @empty { <p class="card card-pad text-center muted">{{ 'votes.noVotes' | t }}</p> }
          </div>
        } @else { <app-skeleton kind="rows" [count]="3" /> }
      } @else if (player()) {
        @if (playerData(); as d) {
          <div class="stagger flex flex-col gap-3">
            @for (m of d.matches; track m.matchId) {
              <section class="card card-pad">
                <div class="mb-2 flex items-baseline justify-between gap-2">
                  <span class="min-w-0 flex-1 truncate font-black">{{ m.place }}</span>
                  <span class="text-xs muted">{{ i18n.date(m.kickoff, { day: 'numeric', month: 'short' }) }}</span>
                </div>
                <div class="flex flex-col gap-2">
                  @for (v of m.votes; track v._id) {
                    <ng-container *ngTemplateOutlet="vote; context: { v: v, who: v.rater }" />
                  }
                </div>
              </section>
            } @empty { <p class="card card-pad text-center muted">{{ 'votes.noVotes' | t }}</p> }
          </div>
        } @else { <app-skeleton kind="rows" [count]="3" /> }
      } @else {
        <div class="seg mb-3">
          <button type="button" [class.on]="tab() !== 'flags'" (click)="go(null)">{{ 'votes.tabMatches' | t }}</button>
          <button type="button" [class.on]="tab() === 'flags'" (click)="go('flags')">{{ 'votes.tabFlags' | t }}@if (flags()?.length) { <span class="chip chip-warn ms-1 !py-0 text-[10px]">{{ flags()!.length }}</span> }</button>
        </div>
        @if (tab() === 'flags') {
          @if (flags(); as list) {
            <div class="stagger flex flex-col gap-2">
              @for (f of list; track $index) {
                <article class="card card-pad flag" [class.off]="f.ignored">
                  <div class="flex items-center gap-2">
                    <app-avatar [url]="f.rater.avatarUrl" [name]="f.rater.name" [size]="2.25" />
                    <span class="flag-arrow" aria-hidden="true">›</span>
                    <app-avatar [url]="f.ratee.avatarUrl" [name]="f.ratee.name" [size]="2.25" />
                    <span class="min-w-0 flex-1 text-sm font-bold leading-tight">{{ flagText(f) }}</span>
                    @if (f.aboutMe) { <span class="chip chip-primary !py-0 text-[10px]">{{ 'votes.aboutYou' | t }}</span> }
                  </div>
                  <div class="mt-1.5 text-xs muted">{{ 'votes.flagMeta' | t: { n: f.matches, d: abs(f.diff), dir: ((f.diff < 0 ? 'votes.lower' : 'votes.higher') | t) } }}</div>
                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" class="btn btn-sm" [ngClass]="f.ignored ? 'btn-ghost' : 'btn-soft'" (click)="ignorePair(f)">{{ (f.ignored ? 'votes.restoreAll' : 'votes.ignoreAll') | t: { name: first(f.ratee.name) } }}</button>
                    <a class="btn btn-sm btn-ghost" routerLink="/organizer/ratings" [queryParams]="{ player: f.ratee._id }">{{ 'votes.seeVotes' | t: { name: first(f.ratee.name) } }}</a>
                  </div>
                </article>
              } @empty { <p class="card card-pad text-center text-sm muted">{{ 'votes.noFlags' | t }}</p> }
            </div>
          } @else { <app-skeleton kind="rows" [count]="2" /> }
        } @else {
          @if (overview(); as o) {
            <div class="stagger card">
              @for (m of o.matches; track m._id; let last = $last) {
                <a class="row-link !py-3" [class.divider]="!$first" routerLink="/organizer/ratings" [queryParams]="{ match: m._id }">
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-bold">{{ m.place }}</span>
                    <span class="block text-xs muted">{{ i18n.date(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short' }) }} · {{ 'votes.nVotes' | t: { n: m.votes } }}@if (m.ignored) { · {{ 'votes.nIgnored' | t: { n: m.ignored } }} }</span>
                  </span>
                  <app-icon name="chevron" class="muted" />
                </a>
              } @empty { <p class="card-pad text-center text-sm muted">{{ 'votes.noMatches' | t }}</p> }
            </div>
            <p class="hint">{{ 'votes.visibleNote' | t }}</p>
          } @else { <app-skeleton kind="rows" [count]="3" /> }
        }
      }
    </div>

    <!-- One vote: who, the six answers, would-play-again, and Ignore / Restore. -->
    <ng-template #vote let-v="v" let-who="who">
      <div class="vote" [class.off]="v.ignored" [class.mine]="v.aboutMe">
        <div class="flex items-center gap-2">
          <app-avatar [url]="who.avatarUrl" [name]="who.name" [size]="1.75" />
          <span class="vname min-w-0 flex-1 truncate text-sm font-bold">{{ who.name }}</span>
          @if (v.aboutMe) { <span class="chip chip-primary !py-0 text-[10px]">{{ 'votes.aboutYou' | t }}</span> }
          @if (v.ignored) { <span class="chip !py-0 text-[10px]">{{ 'votes.ignoredTag' | t }}</span> }
          <button type="button" class="btn btn-sm shrink-0" [ngClass]="v.ignored ? 'btn-primary sent-pop' : 'btn-ghost'" (click)="toggle(v)">{{ (v.ignored ? 'votes.restore' : 'votes.ignore') | t }}</button>
        </div>
        <div class="vpills mt-1.5">
          @if (v.levels) {
            <!-- A bar vote: where each bar started and where the voter left it. -->
            @for (a of attrs; track a) {
              @if (v.levels[a] != null) { <span class="vpill" [ngClass]="moveClass(v, a)"><small>{{ ('attr.short_' + a) | t }}</small>{{ v.from?.[a] ?? '–' }}→{{ v.levels[a] }}</span> }
            }
          } @else {
            @for (a of attrs; track a) {
              @if (v.scores[a]; as w) { <span class="vpill" [ngClass]="w"><small>{{ ('attr.short_' + a) | t }}</small>{{ ('votes.' + w) | t }}</span> }
            }
          }
        </div>
        <div class="mt-1 text-[11px] muted">{{ 'votes.again' | t }}: {{ (v.playAgain ? 'votes.yes' : 'votes.no') | t }}</div>
      </div>
    </ng-template>

    @if (preview(); as p) {
      <div class="sheet-backdrop" appSheet (dismiss)="closePreview()" (click)="closePreview()">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>
          <h2 class="text-lg font-black">{{ 'votes.previewTitle' | t }}</h2>
          <p class="hint !mt-1">{{ 'votes.previewBody' | t }}</p>
          @if (p.loading) {
            <div class="skeleton mt-3 h-24"></div>
          } @else {
            <div class="mt-3 text-sm font-bold gold">{{ 'votes.changeCount' | t: { n: p.changes.length } }}</div>
            <div class="stagger mt-2 flex max-h-[45dvh] flex-col gap-1.5 overflow-y-auto">
              @for (c of p.changes; track c.playerId) {
                <div class="change" [class.ok]="applied()">
                  <span class="min-w-0 flex-1 truncate font-bold">{{ c.name }}</span>
                  <span class="num muted">{{ c.from ?? '–' }}</span>
                  <span class="change-arrow" [class.up]="c.to > (c.from ?? 0)" aria-hidden="true">{{ c.to > (c.from ?? 0) ? '▲' : '▼' }}</span>
                  <span class="num text-lg font-black" [countUp]="c.to"></span>
                </div>
              } @empty { <p class="card-pad text-center text-sm muted">{{ 'votes.noChange' | t }}</p> }
            </div>
            <div class="mt-4 grid grid-cols-2 gap-2">
              <button type="button" class="btn btn-ghost" (click)="closePreview()">{{ 'app.cancel' | t }}</button>
              <button type="button" class="btn btn-primary" [class.sent-pop]="applied()" [disabled]="busy() || applied()" (click)="apply()">
                {{ (applied() ? 'votes.done' : busy() ? 'votes.applying' : 'votes.apply') | t }}
              </button>
            </div>
          }
        </div>
      </div>
    }`
})
export class RatingsAdminPage {
  private api = inject(Api);
  private ui = inject(Ui);
  private router = inject(Router);
  i18n = inject(I18n);
  readonly attrs = ATTRIBUTES;

  /** ?match= (one match's votes), ?player= (votes about one player), ?tab=flags. */
  match = input<string>();
  player = input<string>();
  tab = input<string>();

  overview = signal<VoteMatchList | null>(null);
  matchData = signal<MatchVotes | null>(null);
  playerData = signal<PlayerVotes | null>(null);
  flags = signal<VoteFlag[] | null>(null);
  preview = signal<{ loading: boolean; changes: RatingChange[] } | null>(null);
  applied = signal(false);
  busy = signal(false);

  title = computed(() => {
    if (this.match()) return this.matchData()?.match.place ?? this.i18n.t('votes.title');
    if (this.player()) return this.i18n.t('votes.playerTitle', { name: this.playerData()?.player.name ?? '…' });
    return this.i18n.t('votes.title');
  });

  constructor() {
    effect(() => { this.match(); this.player(); this.tab(); untracked(() => this.load()); });
    inject(LiveService).on(['matches', 'group'], () => this.load());
  }

  /** Switches between the two lists without adding a step to Back. */
  go(tab: string | null) { this.router.navigate([], { queryParams: { tab }, replaceUrl: true }); }

  /** A bar moved up a good way, down a good way, or hardly at all. */
  moveClass(v: VoteView, a: (typeof ATTRIBUTES)[number]) {
    const d = (v.levels?.[a] ?? 0) - (v.from?.[a] ?? v.levels?.[a] ?? 0);
    return d >= 6 ? 'above' : d <= -6 ? 'below' : 'average';
  }

  first = (name: string) => name.split(' ')[0];
  abs = Math.abs;
  flagText(f: VoteFlag) {
    const key = f.type === 'harsh' ? 'votes.flagHarsh' : f.type === 'generous' ? 'votes.flagGenerous' : 'votes.flagMutual';
    return this.i18n.t(key, { name: f.type === 'mutual' ? '' : this.first(f.ratee.name) });
  }

  async load() {
    try {
      // The overview (and its "recalculate" banner) is shown on every view.
      this.overview.set(await this.api.voteMatches());
      if (this.match()) this.matchData.set(await this.api.matchVotes(this.match()!));
      else if (this.player()) this.playerData.set(await this.api.playerVotes(this.player()!));
      else if (this.tab() === 'flags') this.flags.set(await this.api.voteFlags());
      else this.flags.set(await this.api.voteFlags().catch(() => this.flags()));
    } catch (err) { if (!this.overview()) this.ui.error(err); }
  }

  /** Ignore or restore one vote: it changes on screen at once, then the server catches up. */
  async toggle(v: VoteView) {
    const ignored = !v.ignored;
    this.setIgnored(v._id, ignored);
    this.ui.haptic(ignored ? 12 : [8, 30, 8]);
    try {
      await this.api.ignoreVote(v._id, ignored);
      this.overview.update(o => (o ? { ...o, dirty: true } : o));
    } catch (err) { this.setIgnored(v._id, !ignored); this.ui.error(err); }
  }

  private setIgnored(id: string, ignored: boolean) {
    const mark = <T extends VoteView>(v: T): T => (v._id === id ? { ...v, ignored: ignored ? { at: new Date().toISOString(), reason: '' } : null } : v);
    this.matchData.update(d => d && { ...d, raters: d.raters.map(g => ({ ...g, votes: g.votes.map(mark) })) });
    this.playerData.update(d => d && { ...d, matches: d.matches.map(m => ({ ...m, votes: m.votes.map(mark) })) });
  }

  async ignorePair(f: VoteFlag) {
    const ignored = !f.ignored;
    this.flags.update(l => (l ?? []).map(x => (x === f ? { ...x, ignored } : x)));
    this.ui.haptic(12);
    try {
      await this.api.ignoreVotes(f.rater._id!, f.ratee._id!, ignored);
      this.overview.update(o => (o ? { ...o, dirty: true } : o));
    } catch (err) { this.flags.update(l => (l ?? []).map(x => (x.rater._id === f.rater._id && x.ratee._id === f.ratee._id ? { ...x, ignored: !ignored } : x))); this.ui.error(err); }
  }

  async openPreview() {
    this.applied.set(false);
    this.preview.set({ loading: true, changes: [] });
    try {
      const r = await this.api.recalculate(true);
      this.preview.set({ loading: false, changes: r.changes });
    } catch (err) { this.preview.set(null); this.ui.error(err); }
  }

  closePreview() { if (!this.busy()) this.preview.set(null); }

  async apply() {
    this.busy.set(true);
    try {
      const r = await this.api.recalculate(false);
      this.applied.set(true);
      this.ui.haptic([10, 40, 10]);
      this.ui.toast(this.i18n.t('votes.applied', { n: r.changes.length }));
      this.overview.update(o => (o ? { ...o, dirty: false } : o));
      setTimeout(() => { this.busy.set(false); this.preview.set(null); }, 1300);
    } catch (err) { this.busy.set(false); this.ui.error(err); }
  }
}
