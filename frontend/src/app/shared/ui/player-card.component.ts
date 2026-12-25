import { RatingBoxComponent } from './rating-box.component';
import { Rating10Pipe } from '../../core/rating.pipe';
import { BadgesComponent } from './badges.component';
import { TiltDirective } from './tilt.directive';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { ATTRIBUTES, PublicPlayer } from '../../core/models';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { HintService } from './hint-sheet.component';
import { AvatarComponent } from './avatar.component';
import { FigurePictureComponent } from './figure-picture.component';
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
  imports: [RatingBoxComponent, Rating10Pipe, NgClass, TPipe, AvatarComponent, IconComponent, TiltDirective, BadgesComponent, FigurePictureComponent],
  template: `
    @if (variant() === 'row') {
      <div class="flex items-center gap-3 py-2.5">
        <div class="relative shrink-0">
          <app-avatar [url]="player().avatarUrl" [name]="player().name" [size]="3" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span class="line-clamp-2 break-words font-bold leading-tight">{{ player().name }}</span>
            @if (player().provisional) { <span class="chip shrink-0 !px-1.5 !py-0 text-[10px]">{{ 'card.provisional' | t }}</span> }
          </div>
          <!-- Goals, matches and a running streak as icons with numbers. -->
          <div class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 whitespace-nowrap text-xs font-semibold muted num">
            <span class="inline-flex items-center gap-1" [title]="'card.goals' | t"><app-icon name="ball" [size]="12" />{{ player().stats.goals }}</span>
            <span class="inline-flex items-center gap-1" [title]="'card.matches' | t"><app-icon name="calendar" [size]="12" />{{ player().stats.matches }}</span>
            @if ((player().streaks?.attendance || 0) >= 3) { <span class="streak-mini" [title]="'badge.streak' | t: { n: player().streaks!.attendance }"><span class="flame lit" [style.--flame]="1 + (player().streaks!.attendance > 20 ? 20 : player().streaks!.attendance) * 0.03"><app-icon name="flame" [size]="11" /></span>{{ player().streaks!.attendance }}</span> }
            @if (player().form.length) {
              <!-- The last results as letters, not only colours. -->
              <span class="form-mini" role="img" [attr.aria-label]="('card.form' | t) + ': ' + player().form.slice(-5).join(' ')">
                @for (r of player().form.slice(-5); track $index) { <i [class]="'f-' + r">{{ r }}</i> }
              </span>
            }
          </div>
        </div>
        <!-- The rating with the position under it. -->
        <div class="flex w-12 shrink-0 flex-col items-center gap-0.5">
          <app-rating [value]="player().overall" />
          <span class="text-[10px] font-black uppercase muted">{{ ('pos.short_' + player().position) | t }}</span>
        </div>
      </div>
    } @else {
      <article class="fcard" appTilt>
        <header class="fcard-head" [class.fcard-plain]="!showRating()">
          <div class="fcard-top">
            @if (player().figure; as fig) {
              <!-- Their 3D avatar; the photo stays as a small badge (tap it to see it big). -->
              <div class="fcard-figure">
                <app-figure-picture class="fcard-face" [figure]="fig" [px]="160" [alt]="player().name">
                  <app-avatar [url]="player().avatarUrl" [name]="player().name" [size]="5" />
                </app-figure-picture>
                @if (player().avatarUrl) { <app-avatar class="fcard-badge" [url]="player().avatarUrl" [name]="player().name" [size]="2" [zoom]="true" /> }
              </div>
            } @else {
              <app-avatar class="fcard-face" [url]="player().avatarUrl" [name]="player().name" [size]="5" [zoom]="true" />
            }
            @if (showRating()) {
              <div class="fcard-pennant" [attr.data-pos]="player().position">
                <app-rating [value]="player().overall" size="lg" [remember]="own() ? player()._id : null" />
              </div>
            }
          </div>
          <h2 class="fcard-name display">{{ player().name }}</h2>
          @if (player().realName) { <div class="text-xs opacity-80">({{ player().realName }})</div> }
          <div class="fcard-pos" [attr.data-pos]="player().position"><i></i>{{ ('pos.' + player().position) | t }}</div>
          @if (player().provisional) {
            <div class="mt-3 inline-flex rounded-full bg-black/30 px-2.5 py-1 text-xs font-bold">{{ 'card.provisionalHint' | t }}</div>
          }
        </header>

        @if (player().attrs && (!collapsible() || open())) {
          <div class="fcard-skills">
            @for (a of attrs(); track a.key) {
              <div>
                <div class="flex items-baseline justify-between gap-2">
                  <span class="text-xs font-bold muted">{{ ('attr.' + a.key) | t }}</span>
                  <span class="display text-xl num" dir="ltr">{{ a.value | r10 }}</span>
                </div>
                <div class="fcard-bar"><div [style.width.%]="a.value"></div></div>
              </div>
            }
          </div>
        }

        @if (collapsible() && player().attrs) {
          <button type="button" class="fcard-fold" [attr.aria-expanded]="open()" (click)="open.set(!open())">{{ (open() ? 'photo.hideSkills' : 'photo.skills') | t }}</button>
        }

        <div class="fcard-record">
          <div><b class="display num">{{ player().stats.matches }}</b><small>{{ 'card.matches' | t }}</small></div>
          <div><b class="display num">{{ player().stats.goals }}</b><small>{{ 'card.goals' | t }}</small></div>
          <div><b class="display num gold">{{ player().stats.mvp }}</b><small>{{ 'match.potm' | t }}</small></div>
        </div>

        @if (player().form.length) {
          <div class="fcard-row">
            <span class="text-xs font-bold muted">{{ 'card.form' | t }}</span>
            <span class="ms-auto flex items-center gap-1.5" dir="ltr">
              @for (r of player().form.slice(-5); track $index) {
                <span class="fcard-result" [ngClass]="'f-' + r">{{ r }}</span>
              }
            </span>
          </div>
        }

        @if (player().earned?.length || player().badges.length) {
          <!-- Medals, tappable (green ones are streaks still going). -->
          <div class="fcard-row flex-wrap">
            <app-badges class="contents" [earned]="player().earned" />
            @for (b of player().badges; track b) {
              <button type="button" class="medal-btn" [attr.aria-label]="('badge.' + b) | t: { n: badgeCount(b) }" (click)="explain(b)">
                <span class="medal medal-md m-live"><app-icon [name]="badgeIcon[b]" [size]="15" /></span>
                @if (b === 'streak' || b === 'unbeaten') { <span class="medal-count num">{{ badgeCount(b) }}</span> }
              </button>
            }
          </div>
        }
      </article>
    }`
})
export class PlayerCardComponent {
  private hints = inject(HintService);
  private auth = inject(AuthService);
  /** With ratings off the ribbon goes, and the photo and name take the middle of the card. */
  showRating = computed(() => this.auth.ratingsOn() || this.player().overall !== undefined);
  /** Your own card: a rating that went up since you last looked rolls up. */
  own = computed(() => this.auth.player()?._id === this.player()._id);
  private i18n = inject(I18n);
  player = input.required<PublicPlayer>();
  variant = input<'row' | 'full'>('row');
  /** Full card only: keep the six skills folded away until asked for. */
  collapsible = input(false);
  open = signal(false);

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
