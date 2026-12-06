import { TiltDirective } from '../../shared/ui/tilt.directive';
import { BackdropComponent } from '../../shared/ui/backdrop.component';
import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Poll, PollCandidate, PollService, PollStatus, PollType } from '../../core/services/poll.service';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Ui } from '../../core/ui.service';
import { Api } from '../../core/api.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { CountUpDirective } from '../../shared/ui/count-up.directive';
import { PullToRefreshDirective } from '../../shared/ui/pull-to-refresh.directive';
import { celebrate } from '../../core/celebrate';
import { publicName } from '../../core/util';
import { shareCard } from '../../core/share-card';
import { ShareLinks } from '../../core/share-links.service';
import { LiveService } from '../../core/services/live.service';

/**
 * Player of the Week / Month and Team of the Week voting.
 * Two-step vote (tap, then confirm) so nobody votes by accident; results update live.
 * A closed poll shows a congratulations card that can be shared as a picture.
 * The organizer can start and end polls from here.
 */
@Component({
  selector: 'app-polls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, NgTemplateOutlet, RouterLink, TPipe, AvatarComponent, IconComponent, SkeletonComponent, CountUpDirective, PullToRefreshDirective, PagerComponent, InfoButtonComponent, BackdropComponent, TiltDirective],
  template: `
    <div class="page" [pullToRefresh]="reload">
      <app-backdrop />
      <header class="mb-4 flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <h1 class="page-title">{{ 'poll.title' | t }}</h1>
          <p class="text-sm muted">{{ 'poll.subtitle' | t }}</p>
        </div>
        <app-info topic="vote" />
      </header>

      @if (!polls.loaded() && slow()) {
        <p class="card card-pad mb-4 text-sm">⚡ {{ 'poll.waking' | t }}</p>
      }

      <div class="seg mb-4" role="tablist">
        <button role="tab" [class.on]="view() === 'now'" [attr.aria-selected]="view() === 'now'" (click)="view.set('now')">{{ 'poll.tabNow' | t }}</button>
        <button role="tab" [class.on]="view() === 'history'" [attr.aria-selected]="view() === 'history'" (click)="openHistory()">{{ 'poll.tabHistory' | t }}</button>
      </div>

      @if (view() === 'history') {
        <!-- History: finished votes and teams, by month. Tap one to see who won. -->
        <div class="stagger flex flex-col gap-4">
          @for (group of historyGroups(); track group.month) {
            <section>
              <h2 class="section-title !mt-0">{{ group.month }}</h2>
              <div class="card">
                @for (h of group.items; track h._id) {
                  <button class="row-link w-full text-start" [class.divider]="!$first" (click)="openRow.set(openRow() === h._id ? null : h._id)" [attr.aria-expanded]="openRow() === h._id">
                    <app-icon [name]="h.picks > 1 ? 'shirt' : 'trophy'" class="gold" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-bold">{{ titleOf(h) }}</span>
                      <span class="block truncate text-xs muted">{{ periodLabel(h) }}</span>
                    </span>
                    <span class="max-w-[45%] truncate text-sm font-bold gold">{{ winnerLine(h) }}</span>
                    <app-icon name="chevron" class="muted transition-transform" [class.rotate-90]="openRow() === h._id" />
                  </button>
                  @if (openRow() === h._id) {
                    <div class="px-4 pb-4 rise">
                      <div class="flex flex-wrap justify-center gap-3">
                        @for (w of winnersOf(h); track w._id) {
                          <div class="flex w-16 flex-col items-center gap-1 text-center">
                            <app-avatar [url]="w.avatarUrl" [name]="w.name" [size]="3" />
                            <span class="w-full truncate text-xs font-bold">{{ w.name }}</span>
                          </div>
                        }
                      </div>
                      <button class="btn btn-sm btn-soft btn-block mt-3" (click)="shareText(h)"><app-icon name="share" [size]="16" /> {{ 'poll.shareText' | t }}</button>
                    </div>
                  }
                }
              </div>
            </section>
          } @empty {
            @if (historyLoaded()) { <p class="card card-pad text-center text-sm muted">{{ 'poll.noHistory' | t }}</p> }
            @else { <app-skeleton kind="rows" [count]="5" /> }
          }
        </div>
        <app-pager [page]="historyPage()" [pages]="historyPages()" (go)="loadHistory($event)" />
      } @else {

      <!-- This week's team so far, until it's final on Friday -->
      @if (polls.live()?.week; as w) {
        @if (!w.final && w.team.length) {
          <ng-container [ngTemplateOutlet]="liveTeam" [ngTemplateOutletContext]="{ title: 'poll.liveTeam', note: ('poll.afterMatches' | t: { n: w.matches }), team: w.team }" />
        }
      }
      @if (!polls.loaded()) {
        <div class="skeleton mb-3 h-28 !rounded-3xl"></div>
        <app-skeleton kind="rows" [count]="5" />
      } @else if (!polls.polls().length && !polls.live()?.week?.team?.length) {
        <div class="card card-pad text-center">
          <div class="text-5xl">🗳️</div>
          <p class="mt-2 font-bold">{{ 'poll.none' | t }}</p>
          <p class="text-sm muted">{{ 'poll.noneHint' | t }}</p>
        </div>
      }

      @for (poll of pager.items(); track poll._id) {
        <article class="mb-8 rise scroll-mt-4" [id]="'poll-' + poll._id" [class.linked-poll]="poll._id === pollParam()">
          <div class="relative mb-3 overflow-hidden rounded-3xl p-5 text-white shadow-xl"
               [style.background]="poll.isActive ? 'linear-gradient(150deg, #1f6a4b, #0f2a20)' : 'linear-gradient(150deg, #2a3a34, #151d1a)'" style="border: 1px solid rgba(212,173,85,.4)">
            <app-icon class="pointer-events-none absolute -end-3 -top-3 opacity-15" name="trophy" [size]="120" [stroke]="1.2" />
            <span class="status-chip relative" [class.live]="poll.isActive">{{ chipOf(poll) | t }}</span>
            @if (poll.isActive && poll.closesAt) { <span class="relative ms-2 text-xs font-semibold opacity-80">{{ 'poll.closesIn' | t: { t: i18n.duration(closesIn(poll)) } }}</span> }
            <h2 class="display relative mt-2 text-3xl uppercase">{{ ('poll.' + poll.type) | t }}</h2>
            <p class="relative text-xs font-semibold opacity-90">{{ periodLabel(poll) }} · {{ poll.auto ? ('poll.autoPicked' | t) : ((poll.totalVotes === 1 ? 'poll.voteOne' : 'poll.voteMany') | t: { n: poll.totalVotes }) }}</p>
            @if (voteWindow(poll); as v) { <p class="relative mt-0.5 text-xs font-semibold" style="color: #e6c77a">{{ v }}</p> }
          </div>

          @let winners = winnersOf(poll);
          @if (!poll.isActive && winners.length) {
            <div class="mb-3 rise">
              <!-- The congratulations card: this box is what gets shared as a picture. -->
              @let look = lookOf(poll.type);
              <div [id]="'card-' + poll._id" appTilt class="relative overflow-hidden rounded-3xl p-6 text-center text-white"
                   [class.flip-reveal]="flipping().includes(poll._id)" [style.background]="look.background" [style.border]="look.border">
                <div class="text-[11px] font-black uppercase tracking-[0.2em] opacity-90">{{ groupName() }}</div>
                <div class="mt-1 text-2xl font-black" [style.color]="look.accent">{{ look.emblem }} {{ titleOf(poll) }}</div>
                <div class="text-xs font-semibold opacity-80">{{ periodLabel(poll) }}</div>
                @if (poll.picks === 1) {
                  @let w = winners[0];
                  <div class="mx-auto mt-4 w-fit rounded-full p-1.5" style="background: rgba(255,255,255,.3)">
                    <app-avatar [url]="w.avatarUrl" [name]="publicName(w)" [size]="7" />
                  </div>
                  <div class="mt-3 text-3xl font-black leading-tight">{{ 'poll.congrats' | t: { name: publicName(w) } }}</div>
                  <div class="mt-1 text-sm font-semibold opacity-90">{{ 'poll.congratsSub' | t: { title: titleOf(poll) } }}</div>
                  <div class="mt-4 flex flex-wrap justify-center gap-2 text-sm font-black num">
                    <span class="rounded-full bg-black/20 px-3 py-1">⚽ {{ w.goals }}</span>
                    <span class="rounded-full bg-black/20 px-3 py-1">{{ tally(w) }}</span>
                  </div>
                } @else {
                  <div class="mt-4 flex flex-wrap justify-center gap-x-3 gap-y-4">
                    @for (w of winners; track w._id) {
                      <div class="w-[4.75rem]">
                        <div class="mx-auto w-fit rounded-full p-1" style="background: rgba(255,255,255,.3)">
                          <app-avatar [url]="w.avatarUrl" [name]="publicName(w)" [size]="3.5" />
                        </div>
                        <div class="mt-1 truncate text-xs font-black">{{ publicName(w) }}</div>
                        <div class="text-[10px] font-bold opacity-90">{{ ('pos.short_' + w.position) | t }}</div>
                      </div>
                    }
                  </div>
                  <div class="mt-4 text-sm font-semibold opacity-90">{{ poll.auto ? ('poll.autoPicked' | t) : ('poll.congratsSub' | t: { title: titleOf(poll) }) }}</div>
                }
              </div>
              <button class="btn btn-soft btn-block mt-2" [disabled]="sharing()" (click)="shareWinners(poll)">
                <app-icon name="share" [size]="18" /> {{ 'poll.shareCard' | t }}
              </button>
              <!-- Organizer only: why each player made the team. -->
              @if (poll.why) {
                <div class="card card-pad mt-2">
                  <div class="mb-1 flex items-center gap-2"><app-icon name="lock" [size]="14" class="muted" /><span class="text-sm font-bold">{{ 'poll.whyTitle' | t }}</span></div>
                  @for (w of winners; track w._id) {
                    <div class="py-1.5" [class.divider]="!$first">
                      <div class="text-sm font-bold">{{ w.name }}</div>
                      <div class="text-xs muted">{{ whyLine(poll, w._id) }}</div>
                    </div>
                  }
                  <p class="hint">{{ 'poll.whyHint' | t }}</p>
                </div>
              }
            </div>
          }

          @if (poll.isActive && poll.voter && !poll.voter.canVote) {
            <p class="chip chip-warn mb-2 !whitespace-normal !rounded-xl !py-2">{{ 'poll.cantVote' | t: { n: poll.voter.needed, played: poll.voter.played } }}</p>
          } @else if (poll.isActive && !poll.hasVoted) {
            <p class="mb-2 px-1 text-xs font-bold uppercase tracking-wider muted">
              {{ poll.picks > 1 ? ('poll.pickUpTo' | t: { n: poll.picks }) : ('poll.tapThenConfirm' | t) }}
            </p>
          }

          @if (!poll.auto) {
          <div class="flex flex-col gap-2" [attr.role]="poll.picks > 1 ? 'group' : 'radiogroup'">
            @for (c of poll.candidates; track c._id; let i = $index) {
              <button type="button" [attr.role]="poll.picks > 1 ? 'checkbox' : 'radio'" class="card relative flex min-h-[4.75rem] items-center gap-3 overflow-hidden px-3.5 py-3 text-start transition"
                      [attr.aria-checked]="isPicked(poll, c) || poll.myVotes.includes(c._id)"
                      [disabled]="!canVote(poll) || voting()"
                      [ngClass]="isPicked(poll, c) ? '!border-amber-400 ring-2 ring-amber-400' : poll.winnerIds.includes(c._id) ? '!border-amber-400' : ''"
                      (click)="pick(poll, c)">
                @if (showResults(poll)) {
                  <span class="absolute inset-y-0 start-0 transition-all duration-700" style="background: var(--primary-soft)" [style.width.%]="c.percent"></span>
                }
                <span class="relative w-5 text-center text-sm font-black muted">{{ i + 1 }}</span>
                <app-avatar class="relative" [url]="c.avatarUrl" [name]="c.name" [size]="3" />
                <span class="relative min-w-0 flex-1">
                  <span class="flex items-center gap-1.5">
                    <span class="truncate text-base font-black">{{ c.name }}</span>
                    @if (poll.winnerIds.includes(c._id)) { 👑 }
                    @if (poll.myVotes.includes(c._id)) { <span class="chip chip-primary !px-1.5 !py-0 text-[10px]">{{ 'poll.you' | t }}</span> }
                  </span>
                  <span class="text-xs font-semibold muted">{{ ('pos.short_' + c.position) | t }} · ⚽ {{ c.goals }}</span>
                </span>
                <span class="relative text-end">
                  @if (showResults(poll)) {
                    <span class="block text-2xl font-black leading-none num"><span [countUp]="c.percent"></span>%</span>
                    <span class="block whitespace-nowrap text-[11px] font-semibold muted">{{ tally(c) }}</span>
                  } @else if (c.avgRating !== undefined) {
                    <span class="block text-2xl font-black leading-none text-amber-500 num">{{ c.avgRating.toFixed(1) }}</span>
                    <span class="text-[10px] font-bold uppercase muted">{{ 'poll.rating' | t }}</span>
                  }
                </span>
              </button>
            }
          </div>
          }

          @if (showResults(poll) && poll.isActive) {
            <p class="mt-3 text-center text-xs font-semibold muted">{{ 'poll.voted' | t }}</p>
          }
          @if (poll.voter?.canVote && poll.voter!.weight < 1) {
            <p class="mt-1 text-center text-xs muted">{{ 'poll.yourWeight' | t: { w: poll.voter!.weight } }}</p>
          }
          <!-- Organizer: who voted and who still can (never for whom). -->
          @if (poll.turnout && !poll.auto) {
            <details class="card card-pad mt-3">
              <summary class="cursor-pointer text-sm font-bold">{{ 'poll.turnout' | t: { a: poll.turnout.voted.length, b: poll.turnout.voted.length + poll.turnout.notVoted.length } }}</summary>
              <p class="mt-2 text-sm"><b>{{ 'poll.votedList' | t }}</b>&nbsp;<span class="muted">{{ nameList(poll.turnout.voted) }}</span></p>
              <p class="mt-1 text-sm"><b>{{ 'poll.notVotedList' | t }}</b>&nbsp;<span class="muted">{{ nameList(poll.turnout.notVoted) }}</span></p>
              <p class="hint">{{ 'poll.turnoutHint' | t }}</p>
            </details>
          }

          @if (poll.canManage && poll.isActive) {
            <button class="btn btn-soft btn-block mt-4" (click)="shareVote(poll)"><app-icon name="share" [size]="18" /> {{ 'poll.shareVote' | t }}</button>
            @if (closingId() !== poll._id) {
              <button class="btn btn-ghost btn-block mt-4 border-2 border-dashed" style="border-color: var(--border)" (click)="closingId.set(poll._id)">🏁 {{ 'poll.endPoll' | t }}</button>
            } @else {
              <div class="mt-4 grid grid-cols-2 gap-2">
                <button class="btn btn-ghost" (click)="closingId.set(null)">{{ 'poll.keepOpen' | t }}</button>
                <button class="btn btn-primary" [disabled]="busy()" (click)="close(poll)">{{ 'poll.yesEnd' | t }}</button>
              </div>
            }
          }
        </article>
      }
      <app-pager [page]="pager.page()" [pages]="pager.pages()" (go)="pager.go($event)" />

      @if (polls.live()?.month; as mo) {
        @if (!mo.final) {
          <ng-container [ngTemplateOutlet]="liveTeam" [ngTemplateOutletContext]="{ title: 'poll.liveTeamMonth', note: ('poll.afterMatchesMonth' | t: { n: mo.matches, min: mo.minMatches }), team: mo.team }" />
        }
      }
      }
    </div>

    <ng-template #liveTeam let-title="title" let-note="note" let-team="team">
      <article class="card card-pad mb-6 rise" appTilt>
        <div class="flex items-center gap-2">
          <h2 class="min-w-0 flex-1 font-black">{{ title | t }}</h2>
          <span class="status-chip live">{{ 'poll.liveChip' | t }}</span>
        </div>
        <p class="text-xs muted">{{ note }}</p>
        @if (team.length) {
          <div class="mt-3 flex flex-wrap gap-3">
            @for (p of team; track p._id) {
              <a class="flex w-16 flex-col items-center gap-1 text-center" [routerLink]="['/squad', p._id]">
                <app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="3" />
                <span class="w-full truncate text-xs font-bold">{{ p.name }}</span>
              </a>
            }
          </div>
        } @else {
          <p class="mt-2 text-sm muted">{{ 'poll.notYet' | t }}</p>
        }
      </article>
    </ng-template>

    <!-- Confirm bar, above the tab bar, in thumb reach -->
    @if (picked(); as p) {
      <div class="fixed inset-x-0 z-30 px-4 rise" style="bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 0.5rem)">
        <div class="card mx-auto flex max-w-2xl items-center gap-3 p-3 shadow-2xl">
          <div class="min-w-0 flex-1">
            <div class="text-[11px] font-black uppercase tracking-wider muted">
              {{ p.max > 1 ? ('poll.pickedCount' | t: { n: p.candidates.length, max: p.max }) : ('poll.yourPick' | t) }}
            </div>
            <div class="truncate font-black" [ngClass]="p.max > 1 ? 'text-sm' : 'text-lg'">{{ pickedNames() }}</div>
          </div>
          <button class="icon-btn" (click)="picked.set(null)" [disabled]="voting()" [attr.aria-label]="'app.cancel' | t">✕</button>
          <button class="btn btn-primary" (click)="confirm()" [disabled]="voting()">{{ 'poll.confirmVote' | t }}</button>
        </div>
      </div>
    }`
})
export class PollsComponent implements OnInit, OnDestroy {
  polls = inject(PollService);
  auth = inject(AuthService);
  private ui = inject(Ui);
  i18n = inject(I18n);
  private api = inject(Api);

  /** Team of the Week isn't voted: the app picks it. */
  view = signal<'now' | 'history'>('now');
  /** Result cards turning over the first time this phone sees them. */
  flipping = signal<string[]>([]);
  private history = signal<Poll[]>([]);
  historyLoaded = signal(false);
  historyPage = signal(1);
  historyPages = signal(1);
  openRow = signal<string | null>(null);
  /** History by month of the result, newest first. */
  historyGroups = computed(() => {
    const groups = new Map<string, Poll[]>();
    for (const h of this.history()) {
      const month = this.i18n.date(h.closedAt || h.createdAt, { month: 'long', year: 'numeric' });
      groups.set(month, [...(groups.get(month) ?? []), h]);
    }
    return [...groups].map(([month, items]) => ({ month, items }));
  });
  readonly publicName = publicName;
  status = signal<PollStatus | null>(null);
  /** The ballot being built: one player, or up to `max` for Team of the Week. */
  picked = signal<{ pollId: string; max: number; candidates: PollCandidate[] } | null>(null);
  pickedNames = computed(() => (this.picked()?.candidates ?? []).map(c => c.name).join(', '));
  groupName = signal('');
  sharing = signal(false);
  voting = signal(false);
  busy = signal(false);
  closingId = signal<string | null>(null);
  slow = signal(false);
  private slowTimer?: ReturnType<typeof setTimeout>;

  readonly reload = () => this.polls.refresh();
  private links = inject(ShareLinks);
  /** ?poll=… from a shared link: scroll to that vote. */
  pager = new Paged(() => this.polls.polls(), 5);
  pollParam = input<string | undefined>(undefined, { alias: 'poll' });
  private scrolled = false;

  /** Each award has its own card: Week = fire, Month = black and gold, Team = the pitch. */
  lookOf = (type: PollType) => LOOKS[type];
  nameList = (rows: { name: string }[]) => (rows.length ? rows.map(r => r.name).join(', ') : this.i18n.t('org.sumNobody'));

  shareVote(poll: Poll) {
    this.ui.share(`🗳️ ${this.i18n.t('poll.voteText', { title: this.titleOf(poll) })}\n${this.links.url(`/vote?poll=${poll._id}`)}`);
  }

  constructor() {
    effect(() => {
      const id = this.pollParam();
      if (!id || this.scrolled || !this.polls.polls().some(p => p._id === id)) return;
      this.scrolled = true;
      untracked(() => this.pager.showIndex(this.polls.polls().findIndex(p => p._id === id)));
      setTimeout(() => document.getElementById('poll-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
    });
    inject(LiveService).on(['polls', 'matches'], () => { this.polls.refresh().catch(() => {}); this.polls.refreshLive().catch(() => {}); if (this.historyLoaded()) this.loadHistory(this.historyPage()); });
    // Confetti the first time this phone sees a poll's winners (bigger if you're one of them).
    effect(() => {
      const fresh = this.polls.polls().filter(p => !p.isActive && p.winnerIds.length && !celebrated().includes(p._id));
      if (!fresh.length) return;
      remember(fresh.map(p => p._id));
      const me = this.auth.player()?._id;
      const mine = !!me && fresh.some(p => p.winnerIds.includes(me));
      // The card turns over to show the winner, then the confetti.
      untracked(() => this.flipping.set(fresh.map(p => p._id)));
      setTimeout(() => celebrate({ count: mine ? 220 : 140 }), 1050);
    });
  }

  ngOnInit() {
    this.slowTimer = setTimeout(() => this.slow.set(true), 4000);
    this.polls.refresh().catch(err => this.ui.error(err));
    this.polls.startLive();
    this.links.load();
    this.polls.refreshLive().catch(() => {});
    this.api.settings().then(s => this.groupName.set(s.groupName)).catch(() => {});
  }

  ngOnDestroy() {
    this.polls.stopLive();
    clearTimeout(this.slowTimer);
  }

  private async loadStatus() {
    try { this.status.set(await this.polls.getStatus()); } catch { /* optional */ }
  }

  canVote = (poll: Poll) => poll.isActive && !poll.hasVoted && !poll.auto && poll.voter?.canVote !== false;
  showResults = (poll: Poll) => poll.hasVoted || !poll.isActive;
  /** "3 votes", plus the weighted points when they differ ("3 votes · 2.5 pts"). */
  tally = (c: { votes: number; points?: number }) => {
    const votes = this.i18n.t(c.votes === 1 ? 'poll.voteOne' : 'poll.voteMany', { n: c.votes });
    return c.points !== undefined && c.points !== c.votes ? `${votes} · ${this.i18n.t('poll.points', { n: c.points })}` : votes;
  };
  isPicked = (poll: Poll, c: PollCandidate) => this.picked()?.pollId === poll._id && !!this.picked()?.candidates.some(x => x._id === c._id);
  /** Crowned players in winning order. */
  winnersOf = (poll: Poll) => poll.winnerIds.map(id => poll.candidates.find(c => c._id === id)).filter((c): c is PollCandidate => !!c);
  titleOf = (poll: Poll) => this.i18n.t('poll.' + poll.type);
  /** "Week of 5 Dec" or "December 2026". */
  periodLabel = (poll: Poll) => {
    const p = poll.period;
    if (p?.kind === 'month') return this.i18n.date(p.start, { month: 'long', year: 'numeric' });
    if (p) {
      const d = (when: string | number) => this.i18n.date(new Date(when), { weekday: 'short', day: 'numeric', month: 'short' });
      return this.i18n.t('poll.weekDates', { from: d(p.start), to: d(new Date(p.end).getTime() - 1) });
    }
    return this.i18n.date(poll.closedAt || poll.createdAt, { day: 'numeric', month: 'short' });
  };
  /** "Vote: Fri 4 Dec 9:00 am → Sat 5 Dec 9:00 am". */
  voteWindow = (poll: Poll) => {
    if (poll.auto || !poll.opensAt || !poll.closesAt) return '';
    const d = (iso: string) => this.i18n.date(iso, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return this.i18n.t('poll.voteWindow', { from: d(poll.opensAt), to: d(poll.closesAt) });
  };
  /** Plain words for why someone made the team. */
  whyLine = (poll: Poll, id: string) => {
    const w = poll.why?.[id];
    if (!w) return '';
    const parts: string[] = [];
    if (w.skills.length) {
      // "Pace, Attack and Passing"
      const names = w.skills.map(s => this.i18n.t('attr.' + s));
      const ar = this.i18n.lang() === 'ar';
      parts.push(this.i18n.t('poll.whySkills', { skills: names.length > 1 ? names.slice(0, -1).join(ar ? '، ' : ', ') + (ar ? ' و' : ' and ') + names.at(-1) : names[0] }));
    }
    if (w.goals) parts.push(w.goals === 1 ? this.i18n.t('poll.whyGoal') : this.i18n.t('poll.whyGoals', { n: w.goals }));
    if (w.mvp) parts.push(this.i18n.t('match.potm'));
    parts.push(this.i18n.t('poll.whyPlayed', { n: w.played, of: w.of, w: w.wins }));
    return parts.join(' · ');
  };
  /** Open vote, a team picked by the app, or a vote with its winner. */
  chipOf = (poll: Poll) => (poll.isActive ? 'poll.openChip' : poll.auto ? 'poll.finalChip' : 'poll.winnerChip');
  closesIn = (poll: Poll) => Math.max(0, new Date(poll.closesAt!).getTime() - Date.now());
  winnerLine = (poll: Poll) => this.winnersOf(poll).map(w => w.name.split(' ')[0]).join(', ') || '–';

  async openHistory() {
    this.view.set('history');
    if (!this.historyLoaded()) await this.loadHistory(1);
  }

  async loadHistory(page: number) {
    try {
      const h = await this.polls.history(page);
      this.history.set(h.items);
      this.historyPage.set(h.page);
      this.historyPages.set(h.pages);
      this.historyLoaded.set(true);
      this.openRow.set(null);
    } catch (err) { this.ui.error(err); }
  }

  /** Shares an older result again, as a message. */
  shareText(poll: Poll) {
    const winners = this.winnersOf(poll);
    const title = `${this.titleOf(poll)} · ${this.periodLabel(poll)}`;
    this.ui.share(poll.picks === 1
      ? this.i18n.t('poll.congratsText', { name: publicName(winners[0]), title })
      : this.i18n.t('poll.teamText', { title, names: winners.map(publicName).join(', ') }));
  }

  pick(poll: Poll, c: PollCandidate) {
    if (!this.canVote(poll)) return;
    const current = this.picked()?.pollId === poll._id ? this.picked()!.candidates : [];
    let next: PollCandidate[];
    if (current.some(x => x._id === c._id)) next = current.filter(x => x._id !== c._id);
    else if (poll.picks === 1) next = [c];
    else if (current.length >= poll.picks) return; // ballot is full: un-tap someone first
    else next = [...current, c];
    this.ui.haptic();
    this.picked.set(next.length ? { pollId: poll._id, max: poll.picks, candidates: next } : null);
  }

  /** Turns the congratulations card into a picture and opens the phone's share sheet (WhatsApp, email, …). */
  async shareWinners(poll: Poll) {
    const winners = this.winnersOf(poll);
    if (!winners.length) return;
    const title = this.titleOf(poll);
    const text = poll.picks === 1
      ? this.i18n.t('poll.congratsText', { name: publicName(winners[0]), title })
      : this.i18n.t('poll.teamText', { title, names: winners.map(publicName).join(', ') });

    this.sharing.set(true);
    try {
      await shareCard(document.getElementById('card-' + poll._id), `${poll.type}.png`, text, this.ui, this.i18n);
    } finally {
      this.sharing.set(false);
    }
  }

  async confirm() {
    const p = this.picked();
    if (!p) return;
    this.voting.set(true);
    try {
      await this.polls.vote(p.pollId, p.candidates.map(c => c._id));
      this.ui.haptic([10, 40, 10]);
      this.picked.set(null);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.voting.set(false);
    }
  }

  async start(type: PollType, force: boolean) {
    this.busy.set(true);
    try {
      await this.polls.generate(type, force);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  async close(poll: Poll) {
    this.busy.set(true);
    try {
      await this.polls.close(poll._id); // the winners' confetti comes from the check in the constructor
      this.closingId.set(null);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  readonly pendingLabel = computed(() => this.i18n.t('poll.title'));
}

const LOOKS: Record<PollType, { background: string; border: string; accent: string; emblem: string }> = {
  weekly: { background: 'radial-gradient(120% 80% at 50% 0%, #1f6a4b 0%, #13201c 50%, #0b1110 100%)', border: '2px solid rgba(212,173,85,.55)', accent: '#d4ad55', emblem: '' },
  monthly: { background: 'radial-gradient(130% 90% at 50% 0%, #8a6a17 0%, #231a06 45%, #060503 100%)', border: '3px double #e9c35a', accent: '#f6d77c', emblem: '👑' },
  teamMonth: { background: 'radial-gradient(130% 90% at 50% 0%, #6b5214 0%, #1d2a15 45%, #0b1110 100%)', border: '3px double #d4ad55', accent: '#e6c77a', emblem: '' },
  team: { background: 'repeating-linear-gradient(180deg, rgba(255,255,255,.05) 0 28px, transparent 28px 56px), linear-gradient(180deg, #1f6a4b, #0f2a20)', border: '2px solid rgba(212,173,85,.55)', accent: '#d4ad55', emblem: '' }
};

/** Poll ids this phone already celebrated (so confetti plays once, not on every visit). */
const CELEBRATED = 'celebrated:v1';
const celebrated = (): string[] => {
  try { return JSON.parse(localStorage.getItem(CELEBRATED) || '[]'); } catch { return []; }
};
const remember = (ids: string[]) => {
  try { localStorage.setItem(CELEBRATED, JSON.stringify([...celebrated(), ...ids].slice(-30))); } catch { /* storage blocked */ }
};
