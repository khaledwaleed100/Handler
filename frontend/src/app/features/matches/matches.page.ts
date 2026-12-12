import { MapPickerComponent } from '../../shared/ui/map-picker.component';
import { PagerComponent } from '../../shared/ui/pager.component';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Match, MatchList, Venue } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { toIso, todayInput } from '../../core/util';
import { IconComponent } from '../../shared/ui/icon.component';
import { SavedNoteComponent } from '../../shared/ui/saved-note.component';
import { LiveService } from '../../core/services/live.service';
import { SheetDirective } from '../../core/popup.service';
import { TimePickerComponent } from '../../shared/ui/time-picker.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { PullToRefreshDirective } from '../../shared/ui/pull-to-refresh.directive';

@Component({
  selector: 'app-matches',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MapPickerComponent, FormsModule, RouterLink, TPipe, IconComponent, SavedNoteComponent, SkeletonComponent, PullToRefreshDirective, SheetDirective, TimePickerComponent, PagerComponent, InfoButtonComponent],
  template: `
    <div class="page" [pullToRefresh]="reload">
      <header class="page-head">
        <h1 class="page-title">{{ 'nav.matches' | t }}</h1>
        <div class="head-actions">
          <app-info topic="matches" />
          <a routerLink="/calendar" class="icon-btn" [attr.aria-label]="'cal.title' | t"><app-icon name="calendar" /></a>
          @if (auth.isOrganizer()) {
            <!-- A round button, so the title keeps its room on a phone. -->
            <button class="icon-btn btn-primary" (click)="openCreate()" [attr.aria-label]="'match.newMatch' | t" [title]="'match.newMatch' | t"><app-icon name="plus" /></button>
          }
        </div>
      </header>

      <div class="seg mb-4">
        <button [class.on]="scope() === 'upcoming'" (click)="setScope('upcoming')">{{ 'match.upcoming' | t }}</button>
        <button [class.on]="scope() === 'past'" (click)="setScope('past')">{{ 'match.past' | t }}</button>
      </div>

      @if (scope() === 'upcoming' && week().length) {
        <div class="week-strip mb-4" [attr.aria-label]="'match.thisWeek' | t">
          @for (d of week(); track d.key) {
            @if (d.matchId) {
              <a class="week-day has" [routerLink]="['/matches', d.matchId]"><small>{{ i18n.date(d.date, { weekday: 'narrow' }) }}</small><b>{{ i18n.date(d.date, { day: 'numeric' }) }}</b><i></i></a>
            } @else {
              <span class="week-day"><small>{{ i18n.date(d.date, { weekday: 'narrow' }) }}</small><b>{{ i18n.date(d.date, { day: 'numeric' }) }}</b></span>
            }
          }
        </div>
      }

      <app-saved-note [at]="savedAt()" />
      @if (loading() && !list()) {
        <app-skeleton kind="cards" [count]="3" />
      } @else if (list(); as l) {
        @if (!l.matches.length) {
          <div class="card card-pad text-center muted">{{ 'match.none' | t }}</div>
        }
        <div class="stagger flex flex-col gap-3">
          @for (m of l.matches; track m._id) {
            <a class="card card-pad flex items-center gap-4 rise" [routerLink]="['/matches', m._id]">
              <div class="flex w-14 shrink-0 flex-col items-center rounded-xl py-2" style="background: var(--bg-sunk)">
                <span class="text-[11px] font-bold uppercase muted">{{ i18n.date(m.kickoff, { month: 'short' }) }}</span>
                <span class="display text-3xl">{{ i18n.date(m.kickoff, { day: 'numeric' }) }}</span>
                <span class="text-[11px] font-bold muted">{{ i18n.date(m.kickoff, { weekday: 'short' }) }}</span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="truncate font-bold">{{ m.place }}</div>
                <div class="text-sm muted num">{{ i18n.date(m.kickoff, { hour: '2-digit', minute: '2-digit' }) }}</div>
                <div class="mt-1.5 flex flex-wrap gap-1.5">
                  @switch (m.status) {
                    @case ('upcoming') {
                      @if (m.kickedOff) {
                        <span class="chip chip-warn"><app-icon name="edit" [size]="12" /> {{ (auth.isOrganizer() ? 'match.resultMissing' : 'match.resultPending') | t }}</span>
                      } @else {
                      <span class="chip">{{ 'home.spots' | t: { n: m.rsvp.confirmed.length, cap: m.capacity } }}</span>
                      @if (m.myPlace === 'confirmed') { <span class="chip chip-primary">{{ 'home.youreIn' | t }}</span> }
                      @if (m.myPlace === 'waitlist') { <span class="chip chip-warn">{{ 'match.waitlist' | t }}</span> }
                      @if (m.teamsPublished) { <span class="chip" [attr.aria-label]="'match.tabTeams' | t"><app-icon name="shirt" [size]="13" /></span> }
                      @if (m.repeatWeekly) { <span class="chip"><app-icon name="refresh" [size]="12" /> {{ 'match.repeats' | t }}</span> }
                      }
                    }
                    @case ('cancelled') { <span class="chip chip-danger">{{ 'match.cancelled' | t }}</span> }
                    @case ('completed') {
                      @if (m.ratings?.myTaskPending) { <span class="chip chip-warn"><app-icon name="star" [size]="12" /> {{ 'match.rateNow' | t }}</span> }
                    }
                  }
                </div>
              </div>
              @if (m.status === 'completed' && m.score) {
                <!-- Score with my result under it, centred: the same column on every card. -->
                <div class="result-col">
                  <div class="display text-3xl leading-none" dir="ltr">
                    <span style="color: var(--team-a)">{{ m.score.a }}</span><span class="muted">–</span><span style="color: var(--team-b)">{{ m.score.b }}</span>
                  </div>
                  @if (resultOf(m); as r) { <span [class]="'result-pill r-' + r">{{ ('match.result_' + r) | t }}</span> }
                </div>
              } @else {
                <app-icon name="chevron" class="muted" />
              }
            </a>
          }
        </div>
        <app-pager [page]="l.page" [pages]="l.pages" (go)="goTo($event)" />
      }
    </div>

    @if (creating()) {
      <div class="sheet-backdrop" appSheet (dismiss)="creating.set(false)" (click)="creating.set(false)">
        <form class="sheet" (click)="$event.stopPropagation()" (ngSubmit)="create()">
          <div class="sheet-handle"></div>
          <h2 class="mb-4 text-lg font-black">{{ 'match.newMatch' | t }}</h2>
          <label class="field"><span>{{ 'match.place' | t }}</span>
            <input class="input" name="place" [ngModel]="form.place" (ngModelChange)="setPlace($event)" required maxlength="80" list="saved-places" />
            <datalist id="saved-places">@for (p of placeNames(); track p) { <option [value]="p"></option> }</datalist>
          </label>
          <div class="grid grid-cols-2 gap-3">
            <label class="field"><span>{{ 'match.date' | t }}</span>
              <input class="input" type="date" name="date" [(ngModel)]="form.date" [min]="today" required /></label>
            <label class="field order-last col-span-2"><span>{{ 'match.time' | t }}</span>
              <app-time-picker [value]="form.time" (valueChange)="form.time = $event" /></label>
            <label class="field"><span>{{ 'match.capacity' | t }}</span>
              <input class="input num" type="number" name="capacity" [(ngModel)]="form.capacity" min="2" max="22" inputmode="numeric" /></label>
          </div>
          <label class="field"><span>{{ 'match.mapLink' | t }} <span class="muted">({{ 'app.optional' | t }})</span></span>
            <input class="input" type="url" name="mapUrl" [(ngModel)]="form.mapUrl" placeholder="https://maps.google.com/…" dir="ltr" /></label>
          <button type="button" class="btn btn-soft btn-block mb-4" (click)="picking.set(true)"><app-icon name="pin" [size]="18" /> {{ 'venue.pick' | t }}</button>
          <label class="mb-4 flex items-start gap-3">
            <input type="checkbox" name="repeatWeekly" [(ngModel)]="form.repeatWeekly" class="mt-0.5 h-5 w-5 shrink-0 accent-emerald-500" />
            <span><span class="block text-sm font-semibold">🔁 {{ 'match.repeatWeekly' | t }}</span><span class="hint !mt-0.5 block">{{ 'match.repeatHint' | t }}</span></span>
          </label>
          <div class="mt-2 grid grid-cols-2 gap-2">
            <button type="button" class="btn btn-ghost" (click)="creating.set(false)">{{ 'app.cancel' | t }}</button>
            <button class="btn btn-primary" [disabled]="busy() || !form.place || !form.date || !form.time">{{ (busy() ? 'match.creating' : 'match.create') | t }}</button>
          </div>
        </form>
      </div>
    }
    @if (picking()) {
      <app-map-picker (picked)="form.mapUrl = $event; picking.set(false)" (closed)="picking.set(false)" />
    }`
})
export class MatchesPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  private router = inject(Router);
  auth = inject(AuthService);
  i18n = inject(I18n);

  /** ?new=1 opens the create sheet directly (from Home). */
  new = input<string>();
  /** The day chosen on the calendar, for the create sheet. */
  date = input<string>();
  /** ?scope=past&page=2: kept in the address so Back from a match returns to the same list. */
  scopeParam = input<string>(undefined, { alias: 'scope' });
  pageParam = input<string>(undefined, { alias: 'page' });

  scope = signal<'upcoming' | 'past'>('upcoming');
  list = signal<MatchList | null>(null);
  loading = signal(true);
  private page = 1;
  savedAt = signal<number | null>(null);
  creating = signal(false);
  busy = signal(false);
  recentPlaces = signal<string[]>([]);
  venues = signal<Venue[]>([]);
  picking = signal(false);
  /** The next seven days, with the match on each (from the upcoming list). */
  week = computed(() => {
    const matches = this.list()?.matches || [];
    if (!matches.length) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() + i);
      const match = matches.find(m => m.status !== 'cancelled' && new Date(m.kickoff).toDateString() === date.toDateString());
      return { key: date.toDateString(), date: date.toISOString(), matchId: match?._id };
    });
  });
  /** How it went for me: only on finished matches whose teams I can see and played in. */
  resultOf(m: Match): 'W' | 'D' | 'L' | null {
    const me = this.auth.player()?._id;
    if (m.status !== 'completed' || !m.score || !me) return null;
    const onA = m.teamA.includes(me);
    if (!onA && !m.teamB.includes(me)) return null;
    const [us, them] = onA ? [m.score.a, m.score.b] : [m.score.b, m.score.a];
    return us > them ? 'W' : us === them ? 'D' : 'L';
  }
  placeNames = computed(() => [...new Set([...this.venues().map(v => v.name), ...this.recentPlaces()])]);
  readonly today = todayInput();
  form = { place: '', date: todayInput(), time: '20:00', capacity: 10, mapUrl: '', repeatWeekly: false };

  readonly reload = () => this.load();

  constructor() {
    inject(LiveService).on(['matches'], () => this.load());
  }

  ngOnInit() {
    if (this.scopeParam() === 'past') this.scope.set('past');
    const page = Number(this.pageParam());
    if (Number.isInteger(page) && page > 1) this.page = page;
    this.load();
    const day = this.date();
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= this.today) this.form.date = day;
    if (this.new() && this.auth.isOrganizer()) this.openCreate();
  }

  setScope(s: 'upcoming' | 'past') {
    if (s === this.scope()) return;
    this.scope.set(s);
    this.page = 1;
    this.list.set(null);
    this.remember();
    this.load();
  }

  /** Puts the tab and page in the address (replacing it, so Back doesn't step through tabs). */
  private remember() {
    const past = this.scope() === 'past';
    this.router.navigate([], {
      queryParams: { scope: past ? 'past' : null, page: this.page > 1 ? this.page : null },
      queryParamsHandling: 'merge', replaceUrl: true
    });
  }

  async goTo(page: number) {
    this.page = page;
    this.remember();
    await this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async load() {
    const scope = this.scope();
    const page = this.page;
    const current = () => scope === this.scope() && page === this.page;
    // Only the first page is kept for offline use.
    const saved = page === 1 ? this.api.cached.matches(scope) : null;
    if (this.api.showNow(saved)) this.list.set(saved.data);
    this.loading.set(true);
    try {
      const fresh = await this.api.matches(scope, page);
      if (current()) {
        this.page = fresh.page;
        this.list.set(fresh);
        this.savedAt.set(null);
      }
    } catch (err) {
      if (saved && current()) { this.list.set(saved.data); this.savedAt.set(saved.at); } else if (!saved) this.ui.error(err);
    } finally {
      this.loading.set(false);
    }
  }

  async openCreate() {
    this.creating.set(true);
    this.api.venues().then(v => this.venues.set(v)).catch(() => {});
    // Suggest the last place and settings, since groups usually play at the same pitch.
    try {
      const past = await this.api.matches('past');
      const places = [...new Set(past.matches.map((m: Match) => m.place))].slice(0, 5);
      this.recentPlaces.set(places);
      const last = past.matches[0];
      if (last && !this.form.place) {
        this.form = { ...this.form, place: last.place, mapUrl: last.mapUrl, capacity: last.capacity };
      }
    } catch { /* suggestions are optional */ }
  }

  /** Picking a saved pitch brings its map link with it. */
  setPlace(place: string) {
    this.form.place = place;
    const saved = this.venues().find(v => v.name.toLowerCase() === place.trim().toLowerCase());
    if (saved) this.form.mapUrl = saved.mapUrl;
  }

  async create() {
    this.busy.set(true);
    try {
      const m = await this.api.createMatch({
        place: this.form.place.trim(),
        mapUrl: this.form.mapUrl.trim() || undefined,
        kickoff: toIso(this.form.date, this.form.time),
        capacity: Number(this.form.capacity),
        repeatWeekly: this.form.repeatWeekly
      });
      this.creating.set(false);
      this.ui.toast(this.i18n.t('match.created'));
      await this.router.navigate(['/matches', m._id]);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }
}
