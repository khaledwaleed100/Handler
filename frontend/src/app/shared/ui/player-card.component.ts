import { Rating10Pipe } from '../../core/rating.pipe';
import { BadgesComponent } from './badges.component';
import { TiltDirective } from './tilt.directive';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgClass } from '@angular/common';
import { ATTRIBUTES, PublicPlayer } from '../../core/models';
import { CharacterComponent, STYLE_COLOURS } from './character.component';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { HintService } from './hint-sheet.component';
import { ratingTier } from '../../core/util';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';

/**
 * The player card, in two sizes:
 *  - "row":  compact list row (squad list, pickers)
 *  - "full": big profile card (own profile, player page)
 * Only positive public information is shown, never anything negative.
 */
@Component({
  selector: 'app-player-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Rating10Pipe, NgClass, TPipe, AvatarComponent, CharacterComponent, IconComponent, TiltDirective, BadgesComponent],
  template: `
    @if (variant() === 'row') {
      <div class="flex items-center gap-3 py-2.5">
        <div class="relative shrink-0">
          <app-avatar [url]="player().avatarUrl" [name]="player().name" [size]="3" />
          @if (player().overall !== undefined) {
            <span class="absolute -bottom-1 -end-1 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[11px] font-black text-white ring-2 ring-[var(--bg-elev)] num"
                  [ngClass]="'tier-' + tier()">{{ player().overall | r10 }}</span>
          }
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span class="line-clamp-2 break-words font-bold leading-tight">{{ player().name }}</span>
            @if (player().provisional) { <span class="chip shrink-0 !px-1.5 !py-0 text-[10px]">{{ 'card.provisional' | t }}</span> }
          </div>
          <div class="mt-0.5 text-xs font-bold" [style.color]="colour()">{{ ('style.' + player().style) | t }}</div>
          <!-- Goals, matches and a running streak as icons with numbers, so they always fit on one line. -->
          <div class="mt-0.5 flex items-center gap-2.5 whitespace-nowrap text-xs font-semibold muted num">
            <span class="inline-flex items-center gap-1" [title]="'card.goals' | t"><app-icon name="ball" [size]="12" />{{ player().stats.goals }}</span>
            <span class="inline-flex items-center gap-1" [title]="'card.matches' | t"><app-icon name="calendar" [size]="12" />{{ player().stats.matches }}</span>
            @if ((player().streaks?.attendance || 0) >= 3) { <span class="streak-mini" [title]="'badge.streak' | t: { n: player().streaks!.attendance }"><span class="flame lit" [style.--flame]="1 + (player().streaks!.attendance > 20 ? 20 : player().streaks!.attendance) * 0.03"><app-icon name="flame" [size]="11" /></span>{{ player().streaks!.attendance }}</span> }
          </div>
        </div>
        <!-- The crest with the position under it. -->
        <div class="flex w-12 shrink-0 flex-col items-center gap-0.5">
          <app-character [style]="player().style" [size]="2.75" [level]="shownLevel()" [tier]="shownTier()" />
          <span class="text-[10px] font-black uppercase muted">{{ ('pos.short_' + player().position) | t }}</span>
        </div>
        <!-- Room for five results even when there are fewer, so the crests stay in one column. -->
        <div class="flex w-12 shrink-0 justify-end gap-0.5">
          @for (r of player().form.slice(-5); track $index) {
            <span class="h-2 w-2 rounded-full" [ngClass]="r === 'W' ? 'bg-emerald-500' : r === 'D' ? 'bg-slate-400' : 'bg-rose-500'"></span>
          }
        </div>
      </div>
    } @else {
      <div class="card overflow-hidden" appTilt>
        <div class="relative p-5 text-white" [ngClass]="player().overall !== undefined ? 'tier-' + tier() : ''"
             [style.background]="player().overall !== undefined ? null : colour()">
          <div class="absolute inset-0 bg-gradient-to-b from-white/10 to-black/20"></div>
          <div class="relative flex items-center gap-4">
            <app-avatar [url]="player().avatarUrl" [name]="player().name" [size]="4" [zoom]="true" />
            <div class="min-w-0 flex-1">
              @if (player().overall !== undefined) { <div class="text-5xl font-black leading-none num" dir="ltr">{{ player().overall | r10 }}</div> }
              <div class="mt-1 break-words text-xl font-black leading-tight">{{ player().name }}</div>
              @if (player().realName) { <div class="truncate text-xs opacity-90">({{ player().realName }})</div> }
              <div class="text-sm font-bold opacity-90">{{ ('pos.' + player().position) | t }}</div>
            </div>
            <app-character [style]="player().style" [size]="4.75" [level]="shownLevel()" [tier]="shownTier()" />
          </div>
          <div class="relative mt-3 text-sm font-bold">{{ ('style.' + player().style) | t }} · <span class="opacity-90">{{ ('styleHint.' + player().style) | t }}</span></div>
          @if (player().provisional) {
            <div class="relative mt-3 inline-flex rounded-full bg-black/25 px-2.5 py-1 text-xs font-bold">{{ 'card.provisionalHint' | t }}</div>
          }
        </div>

        @if (player().attrs) {
        <div class="grid grid-cols-6 gap-2 p-4">
          @for (a of attrs(); track a.key) {
            <div class="text-center">
              <div class="text-lg font-black num">{{ a.value | r10 }}</div>
              <div class="text-[10px] font-bold uppercase muted">{{ ('attr.short_' + a.key) | t }}</div>
              <div class="progress mt-1 !h-1"><div [style.width.%]="a.value"></div></div>
            </div>
          }
        </div>

        }

        <div class="divider grid grid-cols-3 gap-2 p-4 text-center">
          <div><div class="text-xl font-black num">{{ player().stats.matches }}</div><div class="text-[11px] muted">{{ 'card.matches' | t }}</div></div>
          <div><div class="text-xl font-black num text-emerald-500">{{ player().stats.goals }}</div><div class="text-[11px] muted">{{ 'card.goals' | t }}</div></div>
          <div><div class="text-xl font-black num text-amber-500">{{ player().stats.mvp }}</div><div class="text-[11px] muted">{{ 'card.mvps' | t }}</div></div>
        </div>

        @if (player().earned?.length || player().badges.length || player().form.length) {
          <!-- Badges as tappable medals (green ones are streaks still going), then recent form. -->
          <div class="divider flex flex-wrap items-center gap-x-1 gap-y-2 p-4">
            <app-badges [earned]="player().earned" />
            @for (b of player().badges; track b) {
              <button type="button" class="medal-btn" [attr.aria-label]="('badge.' + b) | t: { n: badgeCount(b) }" (click)="explain(b)">
                <span class="medal medal-md m-live"><app-icon [name]="badgeIcon[b]" [size]="15" /></span>
                @if (b === 'streak' || b === 'unbeaten') { <span class="medal-count num">{{ badgeCount(b) }}</span> }
              </button>
            }
            @if (player().form.length) {
              <span class="ms-auto flex items-center gap-1">
                @for (r of player().form; track $index) {
                  <span class="flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-black text-white"
                        [ngClass]="r === 'W' ? 'bg-emerald-500' : r === 'D' ? 'bg-slate-400' : 'bg-rose-500'">{{ r }}</span>
                }
              </span>
            }
          </div>
        }
      </div>
    }`
})
export class PlayerCardComponent {
  private hints = inject(HintService);
  private i18n = inject(I18n);
  player = input.required<PublicPlayer>();
  variant = input<'row' | 'full'>('row');

  tier = computed(() => ratingTier(this.player().overall ?? 60));
  colour = computed(() => STYLE_COLOURS[this.player().style]);
  /** Level border: the organizer sees everyone's, a player only their own (best this year). */
  shownLevel = computed(() => this.player().myLevel ?? this.player().level ?? 0);
  shownTier = computed(() => this.player().myTier ?? this.player().tier ?? 0);
  attrs = computed(() => ATTRIBUTES.map(key => ({ key, value: this.player().attrs?.[key] ?? 60 })));

  readonly badgeIcon: Record<string, string> = { reliable: 'clock', mvp: 'trophy', scorer: 'ball', veteran: 'shield', streak: 'flame', unbeaten: 'shield' };
  /** The number shown in a badge: Player of the Match wins, or the length of a streak. */
  explain(b: string) {
    this.hints.show({
      icon: this.badgeIcon[b], medal: 'live', title: this.i18n.t('badge.' + b, { n: this.badgeCount(b) }),
      sub: this.i18n.t('live'), text: this.i18n.t('badgeHint.' + b)
    });
  }
  badgeCount = (b: string) => (b === 'streak' ? this.player().streaks?.attendance : b === 'unbeaten' ? this.player().streaks?.unbeaten : this.player().stats.mvp) ?? 0;
}
