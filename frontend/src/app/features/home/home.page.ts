import { MatchDayComponent } from '../../shared/ui/match-day.component';
import { LogoComponent } from '../../shared/ui/logo.component';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Home, MatchWithPlayers } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { LiveService } from '../../core/services/live.service';
import { RsvpCardComponent } from '../../shared/ui/rsvp-card.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle.component';
import { SavedNoteComponent } from '../../shared/ui/saved-note.component';
import { NewsCardComponent } from '../../shared/ui/news-card.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { PullToRefreshDirective } from '../../shared/ui/pull-to-refresh.directive';

/** Home answers one question: "what do I need to do?" */
@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, NewsCardComponent, RsvpCardComponent, IconComponent, AvatarComponent, ThemeToggleComponent, SavedNoteComponent, SkeletonComponent, PullToRefreshDirective, InfoButtonComponent, LogoComponent, MatchDayComponent],
  template: `
    <div class="page" [pullToRefresh]="reload">
      <header class="mb-5">
        <div class="flex items-center gap-2">
          <app-logo kind="mono" [size]="30" />
          <span class="eyebrow min-w-0 flex-1 break-words leading-tight">{{ home()?.groupName }}</span>
          <div class="head-actions">
            <a routerLink="/calendar" class="icon-btn" [attr.aria-label]="'cal.title' | t"><app-icon name="calendar" /></a>
            <app-info topic="home" />
            <app-theme-toggle />
          </div>
        </div>
        <!-- The greeting gets its own line, so a long name is never cut off. -->
        <a routerLink="/me" class="mt-3 flex items-center gap-3" [attr.aria-label]="'nav.me' | t">
          <app-avatar [url]="auth.player()?.avatarUrl" [name]="auth.user()?.name || ''" [size]="3" />
          <h1 class="display min-w-0 text-[2rem] leading-none" style="overflow-wrap: anywhere">{{ 'home.hello' | t: { name: firstName() } }}</h1>
        </a>
      </header>

      <app-saved-note [at]="savedAt()" />
      <app-news-card />
      @if (failed() && !home()) {
        <app-skeleton [failed]="true" (retry)="load()" />
      } @else if (loading() && !home()) {
        <div class="skeleton mb-2 h-3 w-24"></div>
        <app-skeleton kind="match" />
        <div class="skeleton mb-2 mt-6 h-3 w-16"></div>
        <app-skeleton kind="rows" [count]="1" />
      } @else if (home(); as h) {
        @if (dayMatch(); as d) {
          <app-match-day [match]="d" class="mb-3 block" />
        }
        @let now = primary();
        <h2 class="section-title" [class.!mt-0]="!dayMatch()">{{ 'home.now' | t }}</h2>
        @switch (now) {
          @case ('rate') {
            @let r = h.todo.rate[0];
            <a class="hero-card flex flex-col gap-3 rise" [routerLink]="['/matches', r.matchId, 'rate']">
              <app-icon name="star" [size]="32" />
              <span class="display text-3xl leading-tight">{{ 'home.rateTitle' | t: { n: r.count, place: r.place } }}</span>
              <span class="text-sm opacity-80">{{ 'home.rateHint' | t }}</span>
              <span class="btn btn-primary btn-block">{{ 'match.rateNow' | t }}</span>
            </a>
          }
          @case ('reply') { <app-rsvp-card [match]="h.next!" [compact]="dayMatch() === h.next" (changed)="onRsvp($event)" /> }
          @case ('result') {
            @let n = h.todo.needResult![0];
            <a class="hero-card flex flex-col gap-3 rise" [routerLink]="['/matches', n.matchId]" [queryParams]="{ tab: 'result' }">
              <app-icon name="edit" [size]="32" />
              <span class="display text-3xl leading-tight">{{ 'home.needResult' | t: { place: n.place } }}</span>
            </a>
          }
          @case ('disputes') {
            <a class="hero-card flex flex-col gap-3 rise" routerLink="/organizer">
              <app-icon name="clock" [size]="32" />
              <span class="display text-3xl leading-tight">{{ 'home.disputes' | t: { n: h.todo.disputes! } }}</span>
            </a>
          }
          @default {
            <p class="card card-pad text-center text-sm muted"><app-icon name="check" [size]="16" /> {{ 'home.allDone' | t }}</p>
          }
        }

        @if (others() > 0) {
          <details class="mt-2">
            <summary class="btn btn-ghost btn-block list-none">{{ 'home.more' | t: { n: others() } }}</summary>
            <div class="mt-2 flex flex-col gap-2">
              @for (r of h.todo.rate; track r.matchId) {
                @if (now !== 'rate' || !$first) {
                  <a class="card card-pad flex items-center gap-3" [routerLink]="['/matches', r.matchId, 'rate']">
                    <app-icon name="star" [size]="22" />
                    <span class="min-w-0 flex-1 font-bold">{{ 'home.rateTitle' | t: { n: r.count, place: r.place } }}</span>
                    <app-icon name="chevron" class="muted" />
                  </a>
                }
              }
              @for (n of h.todo.needResult || []; track n.matchId) {
                @if (now !== 'result' || !$first) {
                  <a class="card card-pad flex items-center gap-3" [routerLink]="['/matches', n.matchId]" [queryParams]="{ tab: 'result' }">
                    <app-icon name="edit" [size]="22" />
                    <span class="flex-1 font-bold">{{ 'home.needResult' | t: { place: n.place } }}</span>
                    <app-icon name="chevron" class="muted" />
                  </a>
                }
              }
              @if (h.todo.disputes && now !== 'disputes') {
                <a class="card card-pad flex items-center gap-3" routerLink="/organizer">
                  <app-icon name="clock" [size]="22" />
                  <span class="flex-1 font-bold">{{ 'home.disputes' | t: { n: h.todo.disputes } }}</span>
                  <app-icon name="chevron" class="muted" />
                </a>
              }
            </div>
          </details>
        }

        @if (now !== 'reply') {
          @if (!(h.next && dayMatch() === h.next)) { <h2 class="section-title">{{ 'home.nextMatch' | t }}</h2> }
          @if (h.next) {
            <!-- On match day the big card above already shows when and where: just the replies here. -->
            <app-rsvp-card [match]="h.next" [compact]="dayMatch() === h.next" (changed)="onRsvp($event)" class="block" [class.mt-3]="dayMatch() === h.next" />
          } @else {
            <div class="card card-pad text-center">
              <app-icon name="calendar" [size]="36" class="muted" />
              <p class="mt-2 font-bold">{{ 'home.noMatch' | t }}</p>
              <p class="text-sm muted">{{ 'home.noMatchHint' | t }}</p>
              @if (auth.isOrganizer()) {
                <a routerLink="/matches" [queryParams]="{ new: 1 }" class="btn btn-primary mt-4">{{ 'home.createMatch' | t }}</a>
              }
            </div>
          }
        }
      } @else {
        <div class="card card-pad text-center">
          <p class="font-bold">{{ 'app.error' | t }}</p>
          <button class="btn btn-ghost mt-3" (click)="load()">{{ 'app.retry' | t }}</button>
        </div>
      }
    </div>`
})
export class HomePage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  auth = inject(AuthService);
  i18n = inject(I18n);

  home = signal<Home | null>(null);
  loading = signal(true);
  /** Set when the server couldn't be reached and the saved copy is showing. */
  savedAt = signal<number | null>(null);
  failed = signal(false);

  firstName = computed(() => (this.auth.user()?.name || '').split(' ')[0]);
  /** Match day: today's match after kick-off, or the next one when it kicks off today. */
  dayMatch = computed(() => {
    const h = this.home();
    if (!h) return null;
    if (h.today) return h.today;
    return h.next && new Date(h.next.kickoff).toDateString() === new Date().toDateString() ? h.next : null;
  });
  /** The one thing to do now: rate, then reply to the next match, then the organizer's chores. */
  primary = computed(() => {
    const h = this.home();
    if (!h) return null;
    if (h.todo.rate.length) return 'rate' as const;
    if (h.next && !h.next.myRsvp && !h.next.kickedOff && this.auth.player()) return 'reply' as const;
    if (h.todo.needResult?.length) return 'result' as const;
    if (h.todo.disputes) return 'disputes' as const;
    return null;
  });
  /** How many other things wait underneath. */
  others = computed(() => {
    const t = this.home()?.todo;
    if (!t) return 0;
    const first = this.primary();
    return t.rate.length + (t.needResult?.length || 0) + (t.disputes ? 1 : 0) - (first === 'rate' || first === 'result' || first === 'disputes' ? 1 : 0);
  });

  readonly reload = () => this.load();

  constructor() {
    inject(LiveService).on(['matches', 'group', 'players'], () => this.reload());
  }

  ngOnInit() {
    this.load();
  }

  async load() {
    // Last time's copy first, so Home opens instantly; then the fresh one.
    const saved = this.api.cached.home();
    if (this.api.showNow(saved)) this.home.set(saved.data);
    this.loading.set(true);
    this.failed.set(false);
    try {
      this.home.set(await this.api.home());
      this.savedAt.set(null);
    } catch (err) {
      if (saved) { this.home.set(saved.data); this.savedAt.set(saved.at); } else { this.ui.error(err); this.failed.set(true); }
    } finally {
      this.loading.set(false);
    }
  }

  onRsvp(match: MatchWithPlayers) {
    this.home.update(h => (h ? { ...h, next: match } : h));
    const h = this.home();
    if (h) this.api.remember.home(h);
  }
}
