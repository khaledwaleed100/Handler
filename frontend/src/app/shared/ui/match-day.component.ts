import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { MatchWithPlayers } from '../../core/models';
import { Forecast, WeatherService } from '../../core/services/weather.service';
import { teamTitle } from '../../core/team-names';
import { mapLink } from '../../core/util';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { CountUpDirective } from './count-up.directive';
import { TiltDirective } from './tilt.directive';

/** After kick-off with no result yet, it says "playing now" for this long, then "waiting for the result". */
const PLAYING_FOR = 2 * 3600 * 1000;

/**
 * Match day on Home: a big countdown to kick-off, who's coming (or the two named teams), the weather
 * and directions. During the match it says it's being played; afterwards it shows today's result.
 */
@Component({
  selector: 'app-match-day',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, AvatarComponent, IconComponent, CountUpDirective, TiltDirective],
  template: `
    @let m = match();
    <div class="matchday card overflow-hidden rise" appTilt>
      <div class="p-5">
        <div class="flex items-center justify-between gap-3">
          <span class="eyebrow flex items-center gap-2 !text-[#e6c77a]"><span class="live-dot" [class.on]="phase() === 'playing'"></span>{{ 'matchDay.title' | t }}</span>
          @if (weather(); as w) {
            <span class="text-sm font-bold">{{ w.icon }} {{ w.temperature }}°@if (w.rainChance >= 30) { <span class="opacity-80"> · 💧{{ w.rainChance }}%</span> }</span>
          }
        </div>

        @switch (phase()) {
          @case ('before') {
            <div class="mt-4 text-center">
              <div class="text-xs font-bold uppercase tracking-widest opacity-75">{{ 'matchDay.kickoffIn' | t }}</div>
              <div class="display countdown mt-1" dir="ltr">
                @for (part of countdown(); track $index) {
                  <span class="cd-part"><span class="num">{{ part.v }}</span><small>{{ ('matchDay.' + part.u) | t }}</small></span>
                }
              </div>
              <div class="mt-1 text-sm font-semibold opacity-85">{{ i18n.date(m.kickoff, { hour: '2-digit', minute: '2-digit' }) }} · {{ m.place }}</div>
            </div>
          }
          @case ('playing') {
            <div class="mt-4 text-center">
              <div class="display text-4xl">{{ 'matchDay.playing' | t }}</div>
              <div class="text-sm opacity-80">{{ 'matchDay.since' | t: { t: i18n.duration(now() - kickoff()) } }} · {{ m.place }}</div>
            </div>
          }
          @case ('waiting') {
            <div class="mt-4 text-center">
              <div class="display text-3xl">{{ 'matchDay.waitResult' | t }}</div>
              <div class="text-sm opacity-80">{{ m.place }}</div>
            </div>
          }
          @case ('result') {
            <div class="mt-3 text-center">
              <div class="text-xs font-bold uppercase tracking-widest opacity-75">{{ 'matchDay.result' | t }}</div>
              <div class="mt-2 flex items-center justify-center gap-3" dir="ltr">
                <div class="flex-1 text-end text-sm font-black leading-tight" style="color: var(--team-a)">{{ teamName('a') }}</div>
                <div class="display text-6xl pop"><span [countUp]="m.score!.a"></span><span class="mx-1.5 opacity-50">–</span><span [countUp]="m.score!.b"></span></div>
                <div class="flex-1 text-start text-sm font-black leading-tight" style="color: var(--team-b)">{{ teamName('b') }}</div>
              </div>
              @if (scorers().length) {
                <div class="mt-3 text-xs opacity-85">⚽ {{ scorers().join(' · ') }}</div>
              }
              @if (m.mvp) {
                <div class="mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold" style="background: rgba(212,173,85,.2); color: #f3d98c">👑 {{ 'matchDay.potm' | t }}: {{ nameOf(m.mvp) }}</div>
              }
            </div>
          }
        }
      </div>

      <div class="matchday-foot p-4">
        @if (hasTeams()) {
          <div class="grid grid-cols-2 gap-3">
            @for (side of sides(); track side.key) {
              <div class="min-w-0">
                <div class="mb-2 truncate text-xs font-black uppercase" [style.color]="side.color">{{ side.name }}</div>
                <!-- Five equal columns per side: the same on every phone width. -->
                <div class="grid grid-cols-5 gap-1">
                  @for (id of side.ids; track id) {
                    <app-avatar [url]="m.players[id]?.avatarUrl ?? null" [name]="m.players[id]?.name || '?'" [fill]="true" [title]="m.players[id]?.name" />
                  }
                </div>
              </div>
            }
          </div>
        } @else if (phase() === 'before') {
          <div class="mb-2 flex items-center justify-between text-xs font-bold">
            <span>{{ 'matchDay.lineup' | t }} · {{ m.rsvp.confirmed.length }}/{{ m.capacity }}</span>
            @if (m.rsvp.waitlist.length) { <span class="muted">{{ 'matchDay.waiting' | t }}: {{ m.rsvp.waitlist.length }}</span> }
          </div>
          <!-- Five equal columns, so ten players make two even rows on any phone. -->
          <div class="stagger grid grid-cols-5 gap-x-2 gap-y-2">
            @for (id of m.rsvp.confirmed; track id) {
              <span class="rise flex min-w-0 flex-col items-center gap-0.5 text-center">
                <span class="block w-full max-w-[3rem]"><app-avatar [url]="m.players[id]?.avatarUrl ?? null" [name]="m.players[id]?.name || '?'" [fill]="true" /></span>
                <span class="w-full truncate text-[10px] font-semibold">{{ firstName(id) }}</span>
              </span>
            }
          </div>
          <p class="mt-2 text-[11px] muted">{{ 'matchDay.teamsSoon' | t }}</p>
        }

        <div class="mt-3 grid gap-2" [class.grid-cols-2]="m.ratings?.myTaskPending">
          @if (m.ratings?.myTaskPending) {
            <a class="btn btn-primary btn-sm" [routerLink]="['/matches', m._id, 'rate']">⭐ {{ 'matchDay.rate' | t }}</a>
          }
          @if (phase() === 'result') {
            <a class="btn btn-ghost btn-sm" [routerLink]="['/matches', m._id]">{{ 'match.tabPlayers' | t }} <app-icon name="chevron" [size]="16" /></a>
          } @else {
            <a class="btn btn-soft btn-sm" [href]="map()" target="_blank" rel="noopener"><app-icon name="pin" [size]="16" /> {{ 'matchDay.directions' | t }}</a>
          }
        </div>
      </div>
    </div>`
})
export class MatchDayComponent implements OnInit {
  i18n = inject(I18n);
  private weatherService = inject(WeatherService);
  match = input.required<MatchWithPlayers>();

  now = signal(Date.now());
  weather = signal<Forecast | null>(null);

  kickoff = computed(() => new Date(this.match().kickoff).getTime());
  phase = computed(() => {
    const m = this.match();
    if (m.status === 'completed' && m.score) return 'result';
    if (this.now() < this.kickoff()) return 'before';
    return this.now() - this.kickoff() < PLAYING_FOR ? 'playing' : 'waiting';
  });
  /** Hours, minutes, seconds left (hours only when there are some). */
  countdown = computed(() => {
    const left = Math.max(0, Math.floor((this.kickoff() - this.now()) / 1000));
    const pad = (n: number) => String(n).padStart(2, '0');
    const h = Math.floor(left / 3600);
    const parts = [{ v: pad(Math.floor((left % 3600) / 60)), u: 'm' }, { v: pad(left % 60), u: 's' }];
    return h ? [{ v: String(h), u: 'h' }, ...parts] : parts;
  });
  hasTeams = computed(() => this.match().teamA.length > 0 && this.match().teamB.length > 0);
  sides = computed(() => [
    { key: 'a', ids: this.match().teamA, name: this.teamName('a'), color: 'var(--team-a)' },
    { key: 'b', ids: this.match().teamB, name: this.teamName('b'), color: 'var(--team-b)' }
  ]);
  scorers = computed(() => (this.match().stats || []).filter(s => s.goals > 0).sort((a, b) => b.goals - a.goals)
    .map(s => this.nameOf(s.player) + (s.goals > 1 ? ` ×${s.goals}` : '')));
  map = computed(() => mapLink(this.match()));

  teamName = (which: 'a' | 'b') => teamTitle((k, p) => this.i18n.t(k, p), this.match().teamNames, which);
  nameOf = (id: string) => this.match().players[id]?.name ?? this.i18n.t('card.formerPlayer');
  firstName = (id: string) => (this.match().players[id]?.name || '?').split(' ')[0];

  constructor() {
    // The countdown ticks every second; it stops when the card goes away.
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async ngOnInit() {
    if (this.phase() !== 'result') this.weather.set(await this.weatherService.forecastAt(this.match().kickoff));
  }
}
