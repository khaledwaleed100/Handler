import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Position, PublicPlayer } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { MedalCrestComponent } from './medal-crest.component';
import { PitchComponent } from './pitch.component';
import { FigurePictureComponent } from './figure-picture.component';
import { figureFromId } from '../../core/avatar/generated-figure';
import { Figure, Kit } from '../../core/avatar/figure-options';
import { sideKit } from '../../core/avatar/kit';
import { RatingBoxComponent } from './rating-box.component';

type Side = 'a' | 'b';
type Step = { kind: 'team'; side: Side } | { kind: 'player'; side: Side; id: string; n: number; of: number } | { kind: 'versus' };

/** How long each moment stays before the next one, in milliseconds. The last screen waits for a tap. */
const LASTS = { team: 1300, player: 1500 };
/** Back to front, the way line-ups are read out. */
const ORDER: Position[] = ['GK', 'DEF', 'MID', 'FWD'];

/**
 * The walk-out before a match: each side is announced, then its players appear one by one
 * (photo, name, position, rating, best badge), and both sides line up on the pitch at the end.
 * With no second team yet, everyone who's in walks out as one squad.
 * A tap moves on; the X, Esc and the phone's Back button skip it.
 */
@Component({
  selector: 'app-lineup-intro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, AvatarComponent, IconComponent, MedalCrestComponent, RatingBoxComponent, PitchComponent, FigurePictureComponent],
  template: `
    <div class="lineup" [class.side-b]="side() === 'b'" [class.versus]="step().kind === 'versus'" role="dialog" aria-modal="true"
         [attr.aria-label]="'lineup.title' | t" appSheet (dismiss)="done.emit()" (click)="next()">
      <button type="button" class="photo-close" [attr.aria-label]="'lineup.skip' | t" (click)="$event.stopPropagation(); done.emit()"><app-icon name="x" [size]="22" /></button>

      <!-- Re-created on every step, so each one plays its entrance. -->
      @for (s of [step()]; track index()) {
        @switch (s.kind) {
          @case ('team') {
            <div class="lineup-stage">
              <p class="lineup-place">{{ place() }}</p>
              <h2 class="lineup-team display">{{ name($any(s).side) }}</h2>
              <span class="lineup-rule"></span>
            </div>
          }
          @case ('player') {
            @let p = players()[$any(s).id];
            <div class="lineup-stage">
              <p class="lineup-count num" dir="ltr">{{ $any(s).n }}<small>/{{ $any(s).of }}</small></p>
              <div class="lineup-face">
                @if (figureFor($any(s).id, p); as fig) {
                  <!-- Full length, in the team's kit. The photo shows until it is drawn, and stays as a small badge. -->
                  <div class="lineup-figure">
                    <app-figure-picture [figure]="fig" [kit]="kitFor($any(s).side)" mode="full" [px]="300" [alt]="p?.name || ''">
                      <app-avatar class="lineup-photo" [url]="p?.avatarUrl" [name]="p?.name || '?'" [size]="10" />
                    </app-figure-picture>
                    <app-avatar class="lineup-badge" [url]="p?.avatarUrl" [name]="p?.name || '?'" [size]="2.6" />
                  </div>
                } @else {
                  <app-avatar class="lineup-photo" [url]="p?.avatarUrl" [name]="p?.name || '?'" [size]="10" />
                }
              </div>
              <h2 class="lineup-name display">{{ p?.name }}</h2>
              <p class="lineup-role">{{ ('pos.' + (p?.position || 'MID')) | t }}@if (teams()) { · {{ name($any(s).side) }} }</p>
              <div class="lineup-extras">
                <app-rating [value]="p?.overall" size="lg" />
                @if (p?.earned?.[0]; as best) { <app-medal-crest [key]="best.key" [tier]="best.tier" [size]="4" /> }
              </div>
            </div>
          }
          @case ('versus') {
            @if (teams()) {
              <!-- The match page's own pitch; a tap anywhere closes, so the cards don't open here. -->
              <div class="lineup-pitch dark">
                <app-pitch [teamA]="teamA()" [teamB]="teamB()" [players]="players()" [showStrength]="true" [dealing]="true" />
              </div>
            } @else {
              <div class="lineup-stage">
                <div class="lineup-column">
                  <h3 class="display">{{ 'lineup.everyone' | t }}</h3>
                  @for (id of ordered('a'); track id; let i = $index) {
                    <span class="lineup-mini" [style.--i]="i">
                      <app-avatar [url]="players()[id]?.avatarUrl" [name]="players()[id]?.name || '?'" [size]="2.1" />
                      <b>{{ firstName(id) }}</b>
                    </span>
                  }
                </div>
              </div>
            }
          }
        }
      }

      <div class="lineup-progress" aria-hidden="true"><i [style.width.%]="((index() + 1) / steps().length) * 100"></i></div>
      <p class="lineup-hint">{{ (step().kind === 'versus' ? 'lineup.tapClose' : 'lineup.tap') | t }}</p>
    </div>`
})
export class LineupIntroComponent implements OnInit {
  private i18n = inject(I18n);
  teamA = input.required<string[]>();
  teamB = input.required<string[]>();
  players = input.required<Record<string, PublicPlayer>>();
  place = input('');
  done = output<void>();

  /** Two teams to announce, or just the players who are in. */
  teams = computed(() => this.teamB().length > 0);
  sides = computed<Side[]>(() => (this.teams() ? ['a', 'b'] : ['a']));
  index = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;

  steps = computed<Step[]>(() => {
    const list: Step[] = [];
    for (const side of this.sides()) {
      const ids = this.ordered(side);
      list.push({ kind: 'team', side });
      ids.forEach((id, i) => list.push({ kind: 'player', side, id, n: i + 1, of: ids.length }));
    }
    list.push({ kind: 'versus' });
    return list;
  });
  step = computed(() => this.steps()[this.index()] ?? { kind: 'versus' as const });
  side = computed(() => { const s = this.step(); return s.kind === 'versus' ? null : s.side; });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  ngOnInit() { this.wait(); }

  @HostListener('document:keydown.escape')
  onEscape() { this.done.emit(); }

  ordered(side: Side) {
    const rank = (id: string) => ORDER.indexOf(this.players()[id]?.position ?? 'MID');
    return [...(side === 'a' ? this.teamA() : this.teamB())].sort((x, y) => rank(x) - rank(y));
  }
  private made = new Map<string, Figure>();
  /** The avatar to draw for a player: their own, or one made from their id; none if they keep their photo. */
  figureFor = (id: string, p?: PublicPlayer): Figure | null => {
    if (p?.photoOnly) return null;
    if (p?.figure) return p.figure;
    let made = this.made.get(id);
    if (!made) { made = figureFromId(id); this.made.set(id, made); }
    return made;
  };
  /** The kit for a side of the walk-out (with no second team, everyone wears the group's colours). */
  /** Team colours once teams are picked, so the sides are easy to tell apart; before that, each player's own shirt. */
  kitFor = (side: Side): Kit | null => (this.teams() ? sideKit(side === 'a' ? 'A' : 'B') : null);
  name = (side: Side) => this.i18n.t(!this.teams() ? 'lineup.everyone' : side === 'a' ? 'match.teamA' : 'match.teamB');
  firstName = (id: string) => (this.players()[id]?.name ?? '?').split(' ')[0];

  next() {
    if (this.index() >= this.steps().length - 1) { this.done.emit(); return; }
    this.index.update(i => i + 1);
    this.wait();
  }

  private wait() {
    this.stop();
    const kind = this.step().kind;
    if (kind !== 'versus') this.timer = setTimeout(() => this.next(), LASTS[kind]);
  }

  private stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
