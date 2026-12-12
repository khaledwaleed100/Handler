import { IconComponent } from './icon.component';
import { Rating10Pipe } from '../../core/rating.pipe';
import { teamTitle } from '../../core/team-names';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { Position, PublicPlayer } from '../../core/models';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Ui } from '../../core/ui.service';
import { publicName } from '../../core/util';
import { PhotoAction, PhotoViewerService } from './photo-viewer.service';

type Side = 'A' | 'B' | 'bench';
interface Slot { id: string; side: Side }

/**
 * The green pitch.
 *
 * View mode: tap a card to flip it and see the player's attributes.
 * Edit mode (organizer): tap a player, then tap another to swap them, either
 * across teams or with someone on the bench. A live bar shows how even the teams are.
 * Portrait on phones (Team A on top), landscape on wide screens.
 */
@Component({
  selector: 'app-pitch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Rating10Pipe, NgClass, NgTemplateOutlet, TPipe, IconComponent],
  template: `
    <!-- Strength bar -->
    @if (showStrength() && hasNumbers() && !sharing()) {
      <div class="mb-3">
        <div class="mb-1.5 flex items-center justify-between text-xs font-bold">
          <span style="color: var(--team-a)">{{ sideName('a') }} · {{ 'match.strength' | t: { n: (strength().a | r10) } }}</span>
          <span class="chip" [ngClass]="strength().balance >= 95 ? 'chip-primary' : strength().balance >= 88 ? 'chip-warn' : 'chip-danger'">
            {{ 'match.balance' | t: { n: strength().balance } }}
          </span>
          <span style="color: var(--team-b)">{{ 'match.strength' | t: { n: (strength().b | r10) } }} · {{ sideName('b') }}</span>
        </div>
        <div class="flex h-2 overflow-hidden rounded-full" style="background: var(--bg-sunk)">
          <div class="h-full transition-all duration-500" style="background: var(--team-a)" [style.width.%]="strength().shareA"></div>
          <div class="h-full flex-1" style="background: var(--team-b)"></div>
        </div>
      </div>
    }

    <div class="pitch" [class.landscape]="landscape()">
      <div class="pitch-lines">
        <div class="pitch-halfway"></div>
        <div class="pitch-circle"></div>
        <div class="pitch-box top"></div>
        <div class="pitch-box bottom"></div>
      </div>
      <div class="pitch-vs">{{ 'match.vs' | t }}</div>
      <span class="pitch-label start-3 top-3" [style.background]="'color-mix(in srgb, var(--team-a) 80%, black)'">{{ sideName('a') }}</span>
      <span class="pitch-label bottom-3 end-3" [ngClass]="landscape() ? 'md:bottom-auto md:top-3' : ''"
            [style.background]="'color-mix(in srgb, var(--team-b) 80%, black)'">{{ sideName('b') }}</span>

      <div class="absolute inset-0 z-10 flex flex-col px-1 py-8" [ngClass]="landscape() ? 'md:flex-row md:px-10 md:py-4' : ''">
        <!-- Team A half: back line (GK + DEF) near its goal, front line (MID + FWD) near halfway -->
        <div class="flex flex-1 flex-col justify-around" [ngClass]="landscape() ? 'md:flex-row' : ''">
          @for (line of lines().A; track $index) {
            @if (line.length) {
              <div class="flex flex-wrap items-center justify-center gap-1.5 sm:gap-3" [ngClass]="landscape() ? 'md:flex-col' : ''">
                @for (id of line; track id) {
                  <ng-container *ngTemplateOutlet="card; context: { id: id, side: 'A' }" />
                }
              </div>
            }
          }
        </div>
        <!-- Empty strip on the halfway line where the VS badge sits; cards can't go here. -->
        <div class="h-12 shrink-0" [ngClass]="landscape() ? 'md:h-auto md:w-20' : ''" aria-hidden="true"></div>
        <!-- Team B half: mirrored -->
        <div class="flex flex-1 flex-col justify-around" [ngClass]="landscape() ? 'md:flex-row' : ''">
          @for (line of lines().B; track $index) {
            @if (line.length) {
              <div class="flex flex-wrap items-center justify-center gap-1.5 sm:gap-3" [ngClass]="landscape() ? 'md:flex-col' : ''">
                @for (id of line; track id) {
                  <ng-container *ngTemplateOutlet="card; context: { id: id, side: 'B' }" />
                }
              </div>
            }
          }
        </div>
      </div>
    </div>

    <!-- Edit tools -->
    @if (editable()) {
      @if (selected(); as sel) {
        <!-- Swapping: the next tap picks who to swap with. -->
        <div class="mt-3 flex items-center gap-3 rise" role="status">
          <span class="min-w-0 flex-1 text-sm font-bold">{{ 'match.swapWho' | t: { name: nameOf(sel.id) } }}</span>
          <button class="btn btn-sm btn-ghost" (click)="selected.set(null)">{{ 'app.cancel' | t }}</button>
        </div>
      } @else {
        <p class="hint text-center">{{ 'match.tapToSwap' | t }}</p>
      }
      @if (bench().length) {
        <div class="section-title">{{ 'match.bench' | t }}</div>
        <div class="flex flex-wrap gap-2">
          @for (id of bench(); track id) {
            <ng-container *ngTemplateOutlet="card; context: { id: id, side: 'bench' }" />
          }
        </div>
      }
    }

    <ng-template #card let-id="id" let-side="side">
      @let p = players()[id];
      <span class="relative inline-block">
      <button type="button" class="pcard"
              [ngClass]="{ selected: isSelected(id), 'swap-target': isTarget(side) }"
              [attr.aria-label]="p?.name"
              (click)="tap(id, side, $event)">
          <div class="pcard-top" [ngClass]="'pos-' + (p?.position || 'MID')">
            @if (p?.overall !== undefined && !sharing()) {
              <span class="pcard-ovr num">{{ p!.overall | r10 }}</span>
            } @else { <span class="pcard-ovr">–</span> }
            <span class="pcard-pos">{{ ('pos.short_' + (p?.position || 'MID')) | t }}</span>
            <span class="pcard-avatar">
              @if (p?.avatarUrl && !broken().has(p!.avatarUrl!)) { <img [src]="p!.avatarUrl" [alt]="p!.name" loading="lazy" crossorigin="anonymous" (error)="photoFailed(p!.avatarUrl!)" /> }
              @else { <span class="text-[11px] font-black text-white/80">{{ initials(p?.name) }}</span> }
            </span>
          </div>
          <div class="pcard-name">{{ p ? firstName(label(p)) : ('card.formerPlayer' | t) }}</div>
      </button>
      <!-- The MVP crown sits above the card (inside it, the card cut it off over the photo). -->
      @if (mvp() === id) { <span class="pcard-crown" role="img" aria-label="Player of the Match"><app-icon name="trophy" [size]="16" /></span> }
      </span>
    </ng-template>
  `
})
export class PitchComponent {
  private ui = inject(Ui);
  private viewer = inject(PhotoViewerService);
  readonly el = inject(ElementRef<HTMLElement>);

  private i18n = inject(I18n);
  teamA = input<string[]>([]);
  teamB = input<string[]>([]);
  bench = input<string[]>([]);
  players = input.required<Record<string, PublicPlayer>>();
  editable = input(false);
  landscape = input(true);
  showStrength = input(false);
  stats = input<{ player: string; goals: number }[]>([]);
  mvp = input<string | null>(null);
  /** The match, so both sides get their names for it. */
  matchId = input<string | null>(null);
  sideName = (which: 'a' | 'b') => teamTitle(k => this.i18n.t(k), this.matchId(), which);

  changed = output<{ teamA: string[]; teamB: string[] }>();

  readonly selected = signal<Slot | null>(null);
  readonly broken = signal(new Set<string>());
  /** While the pitch is turned into a picture for the group: no ratings, real names. */
  readonly sharing = signal(false);
  // Team strength needs every rating: with some hidden, an average would be wrong.
  hasNumbers = computed(() => [...this.teamA(), ...this.teamB()].every(id => this.players()[id]?.overall !== undefined));
  photoFailed = (url: string) => this.broken.update(set => new Set(set).add(url));
  label = (p: PublicPlayer) => (this.sharing() ? publicName(p) : p.name);

  /**
   * Two lines per team so a phone-width half always fits:
   * back line = keeper + defenders, front line = midfielders + forwards.
   */
  lines = computed(() => {
    const split = (ids: string[]) => {
      const order: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
      const sorted = [...ids].sort((a, b) =>
        order.indexOf(this.players()[a]?.position ?? 'MID') - order.indexOf(this.players()[b]?.position ?? 'MID'));
      const isBack = (id: string) => ['GK', 'DEF'].includes(this.players()[id]?.position ?? 'MID');
      let back = sorted.filter(isBack);
      let front = sorted.filter(id => !isBack(id));
      // Keep lines even-ish when a team is all attackers or all defenders.
      while (back.length > front.length + 2) front = [back.pop()!, ...front];
      while (front.length > back.length + 2) back = [...back, front.shift()!];
      return { back, front };
    };
    const a = split(this.teamA());
    const b = split(this.teamB());
    return { A: [a.back, a.front], B: [b.front, b.back] };
  });

  strength = computed(() => {
    const avg = (ids: string[]) => ids.length ? ids.reduce((s, id) => s + (this.players()[id]?.overall ?? 60), 0) / ids.length : 0;
    const a = avg(this.teamA());
    const b = avg(this.teamB());
    const mean = (a + b) / 2 || 1;
    return {
      a: Math.round(a * 10) / 10,
      b: Math.round(b * 10) / 10,
      balance: Math.max(0, Math.round(100 * (1 - Math.abs(a - b) / mean))),
      shareA: a + b ? (a / (a + b)) * 100 : 50
    };
  });

  isSelected = (id: string) => this.selected()?.id === id;
  isTarget = (side: Side) => {
    const sel = this.selected();
    return !!sel && sel.side !== side;
  };

  /**
   * A tap opens the player's card. In the team editor the card also offers to swap or move them;
   * after "swap", the next tap picks the other player.
   */
  tap(id: string, side: Side, event: Event) {
    const sel = this.selected();
    if (this.editable() && sel) {
      if (sel.id === id) this.selected.set(null);
      else this.swap(sel, { id, side });
      return;
    }
    const p = this.players()[id];
    if (!p || this.sharing()) return;
    const card = event.currentTarget as HTMLElement;
    this.viewer.show({
      url: p.avatarUrl, name: p.name, player: p, source: card.querySelector('.pcard-avatar') ?? card,
      actions: this.editable() ? this.actionsFor({ id, side }) : undefined
    });
  }

  private actionsFor(slot: Slot): PhotoAction[] {
    const t = (key: string, params?: Record<string, string>) => this.i18n.t('match.' + key, params);
    const swap: PhotoAction = { label: t('swap'), primary: true, run: () => { this.selected.set(slot); this.ui.haptic(8); } };
    if (slot.side === 'bench') {
      return [swap, ...(['A', 'B'] as const).map(side => ({ label: t('addTo', { team: this.sideName(side === 'A' ? 'a' : 'b') }), run: () => this.fromBench(slot, side) }))];
    }
    return [
      swap,
      { label: t('moveTo', { team: this.sideName(slot.side === 'A' ? 'b' : 'a') }), run: () => this.moveAcross(slot) },
      { label: t('takeOut'), run: () => this.toBench(slot) }
    ];
  }

  private emit(a: string[], b: string[]) {
    this.selected.set(null);
    this.ui.haptic([8, 30, 8]);
    this.changed.emit({ teamA: a, teamB: b });
  }

  private swap(x: Slot, y: Slot) {
    const a = [...this.teamA()];
    const b = [...this.teamB()];
    const list = (s: Side) => (s === 'A' ? a : s === 'B' ? b : null);
    const lx = list(x.side);
    const ly = list(y.side);
    if (lx) lx[lx.indexOf(x.id)] = y.id;
    if (ly) ly[ly.indexOf(y.id)] = x.id;
    this.emit(a, b);
  }

  moveAcross(sel: Slot) {
    const a = this.teamA().filter(id => id !== sel.id);
    const b = this.teamB().filter(id => id !== sel.id);
    if (sel.side === 'A') b.push(sel.id); else a.push(sel.id);
    this.emit(a, b);
  }

  toBench(sel: Slot) {
    this.emit(this.teamA().filter(id => id !== sel.id), this.teamB().filter(id => id !== sel.id));
  }

  fromBench(sel: Slot, side: 'A' | 'B') {
    this.emit(side === 'A' ? [...this.teamA(), sel.id] : this.teamA(), side === 'B' ? [...this.teamB(), sel.id] : this.teamB());
  }


  nameOf = (id: string) => this.players()[id]?.name ?? '';
  firstName = (name: string) => name.split(' ')[0];
  initials = (name?: string) => (name || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
}
