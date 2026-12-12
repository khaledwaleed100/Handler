import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Api } from '../../core/api.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { Kudo, MatchWithPlayers, STICKERS, Sticker } from '../../core/models';
import { Ui } from '../../core/ui.service';

const MARK: Record<Sticker, string> = { spirit: '💛', pass: '🎯', worker: '💪', joker: '😄' };
const LIMIT = 2;
const OPEN_DAYS = 7;

/** Positive stickers after a match: what everyone got, and (if you played) your own two to give. */
@Component({
  selector: 'app-kudos-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe],
  template: `
    @if (canGive() || received().length) {
      <h2 class="section-title">{{ 'kudos.title' | t }}</h2>
      <div class="card card-pad">
        @for (r of received(); track r.player) {
          <div class="flex items-center justify-between gap-2 py-1">
            <span class="min-w-0 truncate font-semibold">{{ name(r.player) }}</span>
            <span class="shrink-0 whitespace-nowrap text-sm">
              @for (s of r.stickers; track s.sticker) { <span class="chip ms-1">{{ mark[s.sticker] }} {{ ('kudos.' + s.sticker) | t }}@if (s.n > 1) { ×{{ s.n }} }</span> }
            </span>
          </div>
        }
        @if (canGive()) {
          <p class="hint" [class.mt-3]="received().length">{{ 'kudos.hint' | t }}</p>
          @for (slot of picks(); track $index; let i = $index) {
            <div class="mt-2 grid grid-cols-2 gap-2">
              <select class="input" [attr.aria-label]="'kudos.who' | t" [value]="slot.to" (change)="set(i, 'to', $any($event.target).value)">
                <option value="">{{ 'kudos.who' | t }}</option>
                @for (id of others(); track id) { <option [value]="id" [selected]="id === slot.to">{{ name(id) }}</option> }
              </select>
              <select class="input" [attr.aria-label]="'kudos.sticker' | t" [value]="slot.sticker" (change)="set(i, 'sticker', $any($event.target).value)">
                @for (s of stickers; track s) { <option [value]="s" [selected]="s === slot.sticker">{{ mark[s] }} {{ ('kudos.' + s) | t }}</option> }
              </select>
            </div>
          }
          <button type="button" class="btn btn-soft btn-block mt-3" [disabled]="busy()" (click)="send()">{{ 'kudos.send' | t }}</button>
        }
      </div>
    }`
})
export class KudosCardComponent {
  private api = inject(Api);
  private ui = inject(Ui);
  match = input.required<MatchWithPlayers>();
  me = input('');
  changed = output<MatchWithPlayers>();
  readonly stickers = STICKERS;
  readonly mark = MARK;
  busy = signal(false);
  picks = signal<{ to: string; sticker: Sticker }[]>([]);

  private played = computed(() => [...this.match().teamA, ...this.match().teamB]);
  others = computed(() => this.played().filter(id => id !== this.me()));
  canGive = computed(() => this.match().status === 'completed' && this.played().includes(this.me())
    && Date.now() - new Date(this.match().kickoff).getTime() < OPEN_DAYS * 86400000);
  received = computed(() => {
    const by = new Map<string, Kudo[]>();
    for (const k of this.match().kudos || []) by.set(k.player, [...(by.get(k.player) || []), k]);
    return [...by].map(([player, stickers]) => ({ player, stickers }));
  });

  constructor() {
    effect(() => {
      const mine = this.match().myKudos || [];
      untracked(() => this.picks.set(Array.from({ length: LIMIT }, (_, i) => ({ to: mine[i]?.to ?? '', sticker: mine[i]?.sticker ?? STICKERS[i] }))));
    });
  }

  name = (id: string) => this.match().players[id]?.name ?? '';
  set(i: number, key: 'to' | 'sticker', value: string) {
    this.picks.update(list => list.map((p, j) => (j === i ? { ...p, [key]: value } : p)));
  }

  async send() {
    this.busy.set(true);
    try {
      this.changed.emit(await this.api.giveKudos(this.match()._id, this.picks().filter(p => p.to)));
      this.ui.toast('👏');
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }
}
