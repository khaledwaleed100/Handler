import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Position, PublicPlayer } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { MedalCrestComponent } from './medal-crest.component';
import { RatingBoxComponent } from './rating-box.component';

type Side = 'a' | 'b';
type Step = { kind: 'team'; side: Side } | { kind: 'player'; side: Side; id: string; n: number; of: number } | { kind: 'versus' };

/** How long each moment stays before the next one, in milliseconds. */
const LASTS = { team: 1300, player: 1500, versus: 3000 };
/** Back to front, the way line-ups are read out. */
const ORDER: Position[] = ['GK', 'DEF', 'MID', 'FWD'];

/**
 * The walk-out before a match: each side is announced, then its players appear one by one
 * (photo, name, position, rating, best badge), and both sides face each other at the end.
 * A tap moves on; the X, Esc and the phone's Back button skip it.
 */
@Component({
  selector: 'app-lineup-intro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, AvatarComponent, IconComponent, MedalCrestComponent, RatingBoxComponent],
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
              <div class="lineup-face"><app-avatar [url]="p?.avatarUrl" [name]="p?.name || '?'" [size]="10" /></div>
              <h2 class="lineup-name display">{{ p?.name }}</h2>
              <p class="lineup-role">{{ ('pos.' + (p?.position || 'MID')) | t }} · {{ name($any(s).side) }}</p>
              <div class="lineup-extras">
                <app-rating [value]="p?.overall" size="lg" />
                @if (p?.earned?.[0]; as best) { <app-medal-crest [key]="best.key" [tier]="best.tier" [size]="4" /> }
              </div>
            </div>
          }
          @case ('versus') {
            <div class="lineup-stage lineup-versus">
              @for (side of sides; track side; let first = $first) {
                <div class="lineup-column" [class.from-end]="!first">
                  <h3 class="display" [style.color]="side === 'a' ? '#ff9db0' : '#a9c8ff'">{{ name(side) }}</h3>
                  @for (id of ordered(side); track id; let i = $index) {
                    <span class="lineup-mini" [style.--i]="i">
                      <app-avatar [url]="players()[id]?.avatarUrl" [name]="players()[id]?.name || '?'" [size]="2.1" />
                      <b>{{ firstName(id) }}</b>
                    </span>
                  }
                </div>
                @if (first) { <span class="lineup-vs display">{{ 'match.vs' | t }}</span> }
              }
            </div>
          }
        }
      }

      <div class="lineup-progress" aria-hidden="true"><i [style.width.%]="((index() + 1) / steps().length) * 100"></i></div>
      <p class="lineup-hint">{{ 'lineup.tap' | t }}</p>
    </div>`
})
export class LineupIntroComponent implements OnInit {
  private i18n = inject(I18n);
  teamA = input.required<string[]>();
  teamB = input.required<string[]>();
  players = input.required<Record<string, PublicPlayer>>();
  place = input('');
  done = output<void>();

  readonly sides: Side[] = ['a', 'b'];
  index = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;

  steps = computed<Step[]>(() => {
    const list: Step[] = [];
    for (const side of this.sides) {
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
  name = (side: Side) => this.i18n.t(side === 'a' ? 'match.teamA' : 'match.teamB');
  firstName = (id: string) => (this.players()[id]?.name ?? '?').split(' ')[0];

  next() {
    if (this.index() >= this.steps().length - 1) { this.done.emit(); return; }
    this.index.update(i => i + 1);
    this.wait();
  }

  private wait() {
    this.stop();
    this.timer = setTimeout(() => this.next(), LASTS[this.step().kind]);
  }

  private stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
