import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { CalendarMatch } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { LiveService } from '../../core/services/live.service';
import { IconComponent } from '../../shared/ui/icon.component';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';

/** "2026-12-04" in the phone's own time zone. */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Weeks start on Saturday. */
const sinceSaturday = (d: Date) => (d.getDay() + 1) % 7;

/** Every match on a month view. Tap a day to see its matches; the organizer can add one from there. */
@Component({
  selector: 'app-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, IconComponent, InfoButtonComponent],
  template: `
    <div class="page">
      <header class="mb-4 flex items-center gap-2">
        <button class="icon-btn" (click)="back()" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></button>
        <h1 class="page-title min-w-0 flex-1 truncate">{{ 'cal.title' | t }}</h1>
        <app-info topic="calendar" />
      </header>

      <div class="card card-pad">
        <div class="mb-3 flex items-center gap-2">
          <button class="icon-btn" (click)="move(-1)" [attr.aria-label]="'cal.prev' | t"><app-icon name="back" /></button>
          <div class="flex-1 text-center text-lg font-black">{{ i18n.date(month(), { month: 'long', year: 'numeric' }) }}</div>
          <button class="icon-btn" (click)="move(1)" [attr.aria-label]="'cal.next' | t"><app-icon name="chevron" /></button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center">
          @for (w of weekdays(); track w) { <span class="truncate text-[11px] font-bold muted">{{ w }}</span> }
          @for (d of days(); track d.key) {
            <button class="cal-day num" [class.other]="!d.inMonth" [class.today]="d.key === today" [class.on]="d.key === picked()"
                    [attr.aria-pressed]="d.key === picked()" [attr.aria-label]="label(d.date, d.matches.length)" (click)="picked.set(d.key)">
              {{ i18n.number(d.date.getDate()) }}
              <span class="cal-dots">
                @for (m of d.matches.slice(0, 3); track m._id) { <i [class]="dot(m)"></i> }
              </span>
            </button>
          }
        </div>
        <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs muted">
          <span class="cal-key"><i class="next"></i>{{ 'cal.coming' | t }}</span>
          <span class="cal-key"><i class="past"></i>{{ 'cal.played' | t }}</span>
          <span class="cal-key"><i class="off"></i>{{ 'match.cancelled' | t }}</span>
        </div>
      </div>

      <h2 class="section-title">{{ i18n.date(pickedDate(), { weekday: 'long', day: 'numeric', month: 'long' }) }}</h2>
      <div class="flex flex-col gap-2">
        @for (m of pickedMatches(); track m._id) {
          <a class="card card-pad flex items-center gap-3" [routerLink]="['/matches', m._id]">
            <span class="cal-key"><i [class]="dot(m)"></i></span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ m.place }}</span>
              <span class="text-sm muted">{{ i18n.date(m.kickoff, { hour: '2-digit', minute: '2-digit' }) }}
                @if (m.status === 'cancelled') { · {{ 'match.cancelled' | t }} }
                @else if (!m.score) { · {{ 'home.spots' | t: { n: m.confirmed, cap: m.capacity } }} }
              </span>
            </span>
            @if (m.score) { <span class="text-xl font-black num" dir="ltr">{{ m.score.a }}–{{ m.score.b }}</span> }
            @else if (m.myPlace === 'confirmed') { <span class="chip chip-primary">{{ 'home.youreIn' | t }}</span> }
            @else if (m.myPlace === 'waitlist') { <span class="chip chip-warn">{{ 'match.waitlist' | t }}</span> }
          </a>
        } @empty {
          <p class="card card-pad text-center text-sm muted">{{ (loading() ? 'app.loading' : 'cal.none') | t }}</p>
        }
        @if (auth.isOrganizer() && picked() >= today) {
          <a class="btn btn-primary btn-block" routerLink="/matches" [queryParams]="{ new: 1, date: picked() }"><app-icon name="plus" [size]="18" /> {{ 'cal.add' | t }}</a>
        }
      </div>
    </div>`
})
export class CalendarPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  private router = inject(Router);
  private location = inject(Location);
  auth = inject(AuthService);
  i18n = inject(I18n);

  readonly today = dayKey(new Date());
  month = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  picked = signal(this.today);
  private matches = signal<CalendarMatch[]>([]);
  loading = signal(true);
  private request = 0;

  weekdays = computed(() => Array.from({ length: 7 }, (_, i) => this.i18n.date(new Date(2024, 0, 6 + i), { weekday: 'short' })));
  /** Whole weeks covering the month. */
  private range = computed(() => {
    const first = this.month();
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - sinceSaturday(first));
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return { start, end: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 7 - sinceSaturday(last)) };
  });
  private byDay = computed(() => {
    const map = new Map<string, CalendarMatch[]>();
    for (const m of this.matches()) {
      const key = dayKey(new Date(m.kickoff));
      map.set(key, [...(map.get(key) ?? []), m]);
    }
    return map;
  });
  days = computed(() => {
    const { start, end } = this.range();
    const out = [];
    for (let d = start; d < end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const key = dayKey(d);
      out.push({ key, date: d, inMonth: d.getMonth() === this.month().getMonth(), matches: this.byDay().get(key) ?? [] });
    }
    return out;
  });
  pickedDate = computed(() => { const [y, m, d] = this.picked().split('-').map(Number); return new Date(y, m - 1, d); });
  pickedMatches = computed(() => this.byDay().get(this.picked()) ?? []);

  dot = (m: CalendarMatch) => (m.status === 'cancelled' ? 'off' : m.status === 'completed' || new Date(m.kickoff).getTime() <= Date.now() ? 'past' : 'next');
  label = (d: Date, n: number) => `${this.i18n.date(d, { day: 'numeric', month: 'long' })}${n ? `, ${this.i18n.t('cal.matches', { n })}` : ''}`;

  constructor() {
    inject(LiveService).on(['matches'], () => this.load());
  }

  ngOnInit() { this.load(); }

  /** Another month. Its first match day (or first day) is selected, so there is something to read. */
  async move(by: number) {
    const m = this.month();
    this.month.set(new Date(m.getFullYear(), m.getMonth() + by, 1));
    const first = this.month();
    const now = new Date();
    this.picked.set(first.getFullYear() === now.getFullYear() && first.getMonth() === now.getMonth() ? this.today : dayKey(first));
    await this.load();
  }

  async load() {
    const id = ++this.request;
    this.loading.set(true);
    const { start, end } = this.range();
    try {
      const list = await this.api.calendar(start.toISOString(), end.toISOString());
      if (id === this.request) this.matches.set(list); // a slower answer for another month is ignored
    } catch (err) {
      if (id === this.request) this.ui.error(err);
    } finally {
      if (id === this.request) this.loading.set(false);
    }
  }

  back() {
    const before = (history.state as { navigationId?: number } | null)?.navigationId ?? 1;
    if (before > 1) this.location.back();
    else this.router.navigate(['/matches']);
  }
}
