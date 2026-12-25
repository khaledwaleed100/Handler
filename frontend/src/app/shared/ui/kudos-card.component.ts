import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Kudo, MatchWithPlayers, STICKERS, Sticker } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from './avatar.component';
import { ChoiceService } from './choice.component';
import { IconComponent } from './icon.component';
import { StickerMarkComponent } from './sticker-mark.component';

const OPEN_DAYS = 7;

/**
 * Positive stickers after a match: what everyone got, and (if you played) your own to give: one of each sticker,
 * each to a different player. Tap a sticker, pick who it's for; tap it again to take it back.
 */
@Component({
  selector: 'app-kudos-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, AvatarComponent, IconComponent, StickerMarkComponent],
  template: `
    @if (canGive() || received().length) {
      <h2 class="section-title">{{ 'kudos.title' | t }}</h2>

      @if (received().length) {
        <div class="kudo-wall mb-2">
          @for (r of received(); track r.player) {
            <article class="kudo-card">
              <app-avatar [url]="match().players[r.player]?.avatarUrl" [name]="name(r.player)" [size]="3.25" />
              <b>{{ name(r.player) }}</b>
              <ul>
                @for (s of r.stickers; track s.sticker) {
                  <li><app-sticker [name]="s.sticker" [size]="1.4" />{{ ('kudos.' + s.sticker) | t }}@if (s.n > 1) { <i class="num">×{{ s.n }}</i> }</li>
                }
              </ul>
            </article>
          }
        </div>
      }

      @if (canGive()) {
        <div class="card card-pad">
          <p class="mb-3 text-sm muted">{{ 'kudos.hint' | t }}</p>
          <div class="grid grid-cols-2 gap-2">
            @for (s of stickers; track s) {
              @let to = picks()[s];
              <button type="button" class="kudo-tile" [class.on]="!!to" [attr.aria-pressed]="!!to" (click)="tap(s)">
                <app-sticker class="kudo-mark" [name]="s" [size]="3.5" />
                <span class="kudo-name">{{ ('kudos.' + s) | t }}</span>
                @if (to) {
                  <span class="kudo-who">
                    <app-avatar [url]="match().players[to]?.avatarUrl" [name]="name(to)" [size]="1.4" />
                    <span class="min-w-0 truncate">{{ firstName(to) }}</span>
                    <app-icon name="x" [size]="14" />
                  </span>
                } @else {
                  <span class="kudo-pick">{{ 'kudos.who' | t }}</span>
                }
              </button>
            }
          </div>
          <button type="button" class="btn btn-primary btn-block mt-3" [disabled]="busy() || !changed_()" (click)="send()">{{ 'kudos.send' | t }}</button>
        </div>
      }
    } @else if (whenEmpty()) {
      <p class="card card-pad mt-3 text-center text-sm muted">{{ whenEmpty() | t }}</p>
    }`
})
export class KudosCardComponent {
  private api = inject(Api);
  private ui = inject(Ui);
  private i18n = inject(I18n);
  private choices = inject(ChoiceService);
  match = input.required<MatchWithPlayers>();
  me = input('');
  /** Text key to show when there is nothing here (left out: the card just isn't there). */
  whenEmpty = input('');
  changed = output<MatchWithPlayers>();
  readonly stickers = STICKERS;
  busy = signal(false);
  /** Which player each sticker is for, as picked here (not sent yet). */
  picks = signal<Partial<Record<Sticker, string>>>({});

  private played = computed(() => [...this.match().teamA, ...this.match().teamB]);
  canGive = computed(() => this.match().status === 'completed' && this.played().includes(this.me())
    && Date.now() - new Date(this.match().kickoff).getTime() < OPEN_DAYS * 86400000);
  received = computed(() => {
    const by = new Map<string, Kudo[]>();
    for (const k of this.match().kudos || []) by.set(k.player, [...(by.get(k.player) || []), k]);
    // Most stickers first.
    const total = (list: Kudo[]) => list.reduce((t, k) => t + k.n, 0);
    return [...by].map(([player, stickers]) => ({ player, stickers })).sort((a, b) => total(b.stickers) - total(a.stickers));
  });
  private sent = computed(() => Object.fromEntries((this.match().myKudos || []).map(k => [k.sticker, k.to])) as Partial<Record<Sticker, string>>);
  /** Something to send: the picks differ from what was sent before. */
  changed_ = computed(() => STICKERS.some(s => (this.picks()[s] || '') !== (this.sent()[s] || '')));

  constructor() {
    effect(() => {
      const sent = this.sent();
      untracked(() => this.picks.set({ ...sent }));
    });
  }

  name = (id: string) => this.match().players[id]?.name ?? '';
  firstName = (id: string) => this.name(id).split(' ')[0];

  tap(sticker: Sticker) {
    const picks = this.picks();
    if (picks[sticker]) { this.picks.set({ ...picks, [sticker]: undefined }); return; }
    const taken = new Set(Object.values(picks));
    const m = this.match();
    const mine = m.teamA.includes(this.me()) ? 'a' : 'b';
    // My own side first.
    const sides = (mine === 'a' ? [m.teamA, m.teamB] : [m.teamB, m.teamA]).map((ids, i) => ({
      ids, team: this.i18n.t((i === 0) === (mine === 'a') ? 'match.teamA' : 'match.teamB')
    }));
    this.choices.show({
      title: this.i18n.t('kudos.' + sticker),
      faces: { emblem: sticker, hint: this.i18n.t('kudos.who') },
      options: sides.flatMap(side => side.ids.filter(id => id !== this.me() && !taken.has(id)).map(id => ({
        value: id, label: this.name(id), avatar: m.players[id]?.avatarUrl, group: side.team,
        note: m.players[id] ? this.i18n.t('pos.' + m.players[id].position) : ''
      }))),
      pick: id => this.picks.update(p => ({ ...p, [sticker]: id }))
    });
  }

  async send() {
    this.busy.set(true);
    try {
      const list = STICKERS.filter(s => this.picks()[s]).map(sticker => ({ to: this.picks()[sticker]!, sticker }));
      this.changed.emit(await this.api.giveKudos(this.match()._id, list));
      this.ui.toast('👏');
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }
}
