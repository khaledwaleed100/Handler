import { TiltDirective } from './tilt.directive';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { MatchWithPlayers, RsvpStatus } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { Forecast, WeatherService } from '../../core/services/weather.service';
import { googleCalendarLink, mapLink } from '../../core/util';
import { IconComponent } from './icon.component';
import { kickBall } from '../../core/motion';

/** The "next match" card: when, where, weather, how many are in, and your answer: big In (or Join waitlist) / Out
 * buttons until you reply, then what you said with a small "Change". */
@Component({
  selector: 'app-rsvp-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, RouterLink, TPipe, IconComponent, TiltDirective],
  template: `
    @let m = match();
    <div class="card overflow-hidden" appTilt>
      @if (!compact()) {
      <div class="ticket p-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="eyebrow !text-[#e6c77a]">{{ i18n.date(m.kickoff, { weekday: 'long', day: 'numeric', month: 'short' }) }}</div>
            <div class="display mt-1 whitespace-nowrap text-5xl max-[339px]:text-4xl">{{ i18n.date(m.kickoff, { hour: '2-digit', minute: '2-digit' }) }}</div>
            <a class="flex min-h-8 items-center gap-1 truncate text-sm font-semibold underline-offset-2 hover:underline" [href]="map()" target="_blank" rel="noopener">
              <app-icon name="pin" [size]="16" /> {{ m.place }}
            </a>
          </div>
          <div class="text-end">
            <div class="rounded-full px-2.5 py-1 text-xs font-bold" style="background: rgba(212,173,85,.18); color: #e6c77a">{{ countdown() }}</div>
            @if (weather(); as w) {
              <div class="mt-2 text-sm font-bold">{{ w.icon }} {{ w.temperature }}°</div>
              @if (w.rainChance >= 30) { <div class="text-xs opacity-90">💧 {{ w.rainChance }}%</div> }
            }
          </div>
        </div>
      </div>
      }

      <div class="p-4" [class.ticket-stub]="!compact()">
        <div class="mb-1.5 flex items-center justify-between text-sm font-bold">
          <span [class.count-pop]="bump()">{{ 'home.spots' | t: { n: m.rsvp.confirmed.length, cap: m.capacity } }}</span>
          <span class="muted">
            @if (spotsLeft() > 0) { {{ 'home.spotsLeft' | t: { n: spotsLeft() } }} }
            @else if (m.rsvp.waitlist.length) { {{ 'home.waiting' | t: { n: m.rsvp.waitlist.length } }} }
            @else { {{ 'home.full' | t }} }
          </span>
        </div>
        <div class="progress mb-4" [class.bump]="bump()"><div [style.width.%]="(m.rsvp.confirmed.length / m.capacity) * 100"></div></div>

        @if (m.status === 'upcoming') {
          @if (m.myRsvp && !changing()) {
            <!-- Answered: a statement, not a button. "Change" brings the two answers back. -->
            <div class="rsvp-state" [ngClass]="m.myPlace === 'confirmed' ? 'is-in' : m.myPlace === 'waitlist' ? 'is-waiting' : 'is-out'">
              <span class="rsvp-mark"><app-icon [name]="m.myPlace === 'confirmed' ? 'check' : m.myPlace === 'waitlist' ? 'clock' : 'x'" [size]="16" /></span>
              <span class="min-w-0 flex-1" role="status">
                @if (m.myPlace === 'confirmed') { {{ 'home.youreIn' | t }} }
                @else if (m.myPlace === 'waitlist') { {{ 'home.waitlist' | t: { n: waitPos() } }} }
                @else { {{ 'home.youreOut' | t }} }
              </span>
              <button type="button" class="rsvp-change" [disabled]="busy()" (click)="changing.set(true)">{{ 'home.change' | t }}</button>
            </div>
          } @else {
            <div class="grid grid-cols-2 gap-2">
              <button class="btn !px-2 text-sm" [disabled]="busy()" [attr.aria-pressed]="m.myRsvp === 'in'"
                      [ngClass]="m.myRsvp === 'out' ? 'btn-ghost' : 'btn-primary'"
                      (click)="reply('in', $event)">{{ (m.myPlace === 'waitlist' ? 'home.onWaitlist' : full() && m.myPlace !== 'confirmed' ? 'home.joinWaitlist' : 'home.in') | t }}</button>
              <button class="btn !px-2 text-sm" [disabled]="busy()" [attr.aria-pressed]="m.myRsvp === 'out'" [ngClass]="m.myRsvp === 'out' ? 'btn-danger' : 'btn-ghost'"
                      (click)="reply('out', $event)">{{ 'home.out' | t }}</button>
            </div>
          }
        }

        <div class="mt-2 grid grid-cols-2 gap-2">
          @if (m.teamsPublished && (m.teamA.length || m.teamB.length) && showLink()) {
            <a class="btn btn-sm btn-soft" [routerLink]="['/matches', m._id]">👕 {{ 'home.seeTeams' | t }}</a>
          } @else if (showLink()) {
            <a class="btn btn-sm btn-ghost" [routerLink]="['/matches', m._id]">{{ 'match.tabPlayers' | t }} <app-icon name="chevron" [size]="16" /></a>
          }
          <a class="btn btn-sm btn-ghost !px-2 whitespace-nowrap" [class.col-span-2]="!showLink()" [href]="calendarUrl()" target="_blank" rel="noopener"><app-icon name="calendar" [size]="16" /> {{ 'match.addToCalendar' | t }}</a>
        </div>
      </div>
    </div>`
})
export class RsvpCardComponent implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private auth = inject(AuthService);
  private ui = inject(Ui);
  private weatherService = inject(WeatherService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  match = input.required<MatchWithPlayers>();
  showLink = input(true);
  /** Match day: the match-day card above shows the time and place, so only the replies are shown. */
  compact = input(false);
  changed = output<MatchWithPlayers>();

  busy = signal(false);
  /** "Change" was tapped: the two answers are showing again. */
  changing = signal(false);
  /** Someone just joined: the bar and the count bounce once. */
  bump = signal(false);
  weather = signal<Forecast | null>(null);

  /** Every spot is taken: "I'm in" becomes "Join the waitlist". */
  full = computed(() => this.match().rsvp.confirmed.length >= this.match().capacity);
  spotsLeft = computed(() => Math.max(0, this.match().capacity - this.match().rsvp.confirmed.length));
  waitPos = computed(() => {
    const me = this.auth.player()?._id;
    return (me ? this.match().rsvp.waitlist.indexOf(me) : -1) + 1 || 1;
  });
  countdown = computed(() => {
    const ms = new Date(this.match().kickoff).getTime() - Date.now();
    return ms > 0 ? this.i18n.t('home.kickoffIn', { t: this.i18n.duration(ms) }) : this.i18n.t('home.startedAgo', { t: this.i18n.duration(ms) });
  });
  map = computed(() => mapLink(this.match()));

  constructor() {
    let last: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const n = this.match().rsvp.confirmed.length;
      if (last !== null && n > last) {
        untracked(() => this.bump.set(false));
        // Restart the animation on the next frame.
        requestAnimationFrame(() => this.bump.set(true));
        clearTimeout(timer);
        timer = setTimeout(() => this.bump.set(false), 800);
      }
      last = n;
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  async ngOnInit() {
    this.weather.set(await this.weatherService.forecastAt(this.match().kickoff));
  }

  async reply(status: RsvpStatus, event?: Event) {
    const before = this.match();
    this.changing.set(false);
    if (before.myRsvp === status) return;
    this.busy.set(true);
    this.ui.haptic();
    // Show the answer at once; the server's version replaces it (or it's undone on failure).
    const guess = this.withReply(before, status);
    this.changed.emit(guess);
    if (guess.myPlace === 'confirmed') {
      const r = (event?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect();
      const bar = this.host.nativeElement.querySelector('.progress')?.getBoundingClientRect();
      if (r && bar) kickBall(r, { x: bar.left + bar.width * Math.min(1, guess.rsvp.confirmed.length / guess.capacity), y: bar.top + bar.height / 2 });
    }
    try {
      this.changed.emit(await this.api.rsvp(before._id, status));
    } catch (err) {
      this.changed.emit(before);
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  /** Best guess of the lists after my reply, using the same rules as the server (first come, first in). */
  private withReply(m: MatchWithPlayers, status: RsvpStatus): MatchWithPlayers {
    const me = this.auth.player()?._id;
    if (!me) return { ...m, myRsvp: status };
    const without = (ids: string[]) => ids.filter(id => id !== me);
    const lists = { confirmed: without(m.rsvp.confirmed), waitlist: without(m.rsvp.waitlist), out: without(m.rsvp.out) };
    // Leaving frees a spot for the first person waiting.
    if (m.rsvp.confirmed.includes(me) && lists.waitlist.length) lists.confirmed.push(lists.waitlist.shift()!);
    let myPlace: MatchWithPlayers['myPlace'] = null;
    if (status === 'in') {
      myPlace = lists.confirmed.length < m.capacity ? 'confirmed' : 'waitlist';
      lists[myPlace].push(me);
    } else {
      lists.out.push(me);
    }
    return { ...m, rsvp: lists, myRsvp: status, myPlace };
  }

  calendarUrl = computed(() => googleCalendarLink(this.match(), `⚽ The Handler · ${this.match().place}`));
}
