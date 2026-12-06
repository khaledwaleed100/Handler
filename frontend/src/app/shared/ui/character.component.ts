import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { PlayerStyle } from '../../core/models';

/** One shape of a crest. f = fill, s = stroke: E light, D dark, A the style's accent. */
interface Part { d: string; f?: 'E' | 'D' | 'A'; s?: 'D' | 'A'; w?: number; glint?: boolean }

const SHIELD = 'M50 3L91 14V50Q91 81 50 97Q9 81 9 50V14Z';
const INNER = 'M50 9L85 18.5V50Q85 77 50 90.5Q15 77 15 50V18.5Z';
const LIGHT = '#eef2f6';
const DARK = '#0b1220';

/** Each playing style is a club-style crest: an animal head on a shield. */
const CRESTS: Record<PlayerStyle, { shield: string; accent: string; parts: Part[] }> = {
  // Cheetah: pace
  rocket: { shield: '#7c2d12', accent: '#fb923c', parts: [
    { d: 'M24 34L28 15L41 28Z M76 34L72 15L59 28Z', f: 'E' },
    { d: 'M28 30L30 21L36 27Z M72 30L70 21L64 27Z', f: 'D' },
    { d: 'M50 24L66 28L76 38L74 56L64 72L50 80L36 72L26 56L24 38L34 28Z', f: 'E' },
    { d: 'M50 31l2.5 3.5-2.5 3.5-2.5-3.5Z M41 35l2 3-2 3-2-3Z M59 35l2 3-2 3-2-3Z M30 56l2 3-2 3-2-3Z M70 56l2 3-2 3-2-3Z', f: 'D' },
    { d: 'M30 42L46 47.5L44 49L30 45Z M70 42L54 47.5L56 49L70 45Z', f: 'D' },
    { d: 'M33 47L45 50L39 54Z M67 47L55 50L61 54Z', f: 'A', glint: true },
    { d: 'M43 53L46 54L41 70L38 68Z M57 53L54 54L59 70L62 68Z', f: 'D' },
    { d: 'M45 60H55L50 66Z', f: 'D' },
    { d: 'M50 66V70M44 73L50 70L56 73', s: 'D', w: 2 }
  ] },
  // Shark: attack
  finisher: { shield: '#7f1d1d', accent: '#f87171', parts: [
    { d: 'M46 27L57 6L60 28Z', f: 'E' },
    { d: 'M50 24L70 30L80 46L74 64L50 76L26 64L20 46L30 30Z', f: 'E' },
    { d: 'M27 39L45 44L44 46.5L27 42Z M73 39L55 44L56 46.5L73 42Z', f: 'D' },
    { d: 'M30 45L43 48L35 52Z M70 45L57 48L65 52Z', f: 'A', glint: true },
    { d: 'M24 51L27 59M28.5 50L31.5 58M76 51L73 59M71.5 50L68.5 58', s: 'D', w: 2 },
    { d: 'M31 57H69L61 69H39Z', f: 'D' },
    { d: 'M33 57L36 62L39 57L42 62L45 57L48 62L51 57L54 62L57 57L60 62L63 57L66 62L67 57Z', f: 'E' },
    { d: 'M41 69L44 65L47 69L50 65L53 69L56 65L59 69Z', f: 'E' }
  ] },
  // Fox: passing
  playmaker: { shield: '#4c1d95', accent: '#c4b5fd', parts: [
    { d: 'M22 44L19 9L43 28Z M78 44L81 9L57 28Z', f: 'E' },
    { d: 'M25 36L23 18L36 29Z M75 36L77 18L64 29Z', f: 'D' },
    { d: 'M50 26L66 28L80 42L91 54L64 66L50 85L36 66L9 54L20 42L34 28Z', f: 'E' },
    { d: 'M9 54L36 59L50 65L64 59L91 54', s: 'D', w: 2 },
    { d: 'M50 30L54 39L50 45L46 39Z', f: 'D' },
    { d: 'M28 42L45 46L44 48L28 45Z M72 42L55 46L56 48L72 45Z', f: 'D' },
    { d: 'M30 47L44 50L37 53Z M70 47L56 50L63 53Z', f: 'A', glint: true },
    { d: 'M46 74H54L50 80Z', f: 'D' }
  ] },
  // Rhino: defence
  wall: { shield: '#1e3a8a', accent: '#93c5fd', parts: [
    { d: 'M28 34L19 15L39 27Z M72 34L81 15L61 27Z', f: 'E' },
    { d: 'M27 30L23 20L34 27Z M73 30L77 20L66 27Z', f: 'D' },
    { d: 'M36 26H64L74 40L77 60L68 82H32L23 60L26 40Z', f: 'E' },
    { d: 'M24 44L40 47.5L39 50L24 47Z M76 44L60 47.5L61 50L76 47Z', f: 'D' },
    { d: 'M27 50L38 52L32 55Z M73 50L62 52L68 55Z', f: 'A', glint: true },
    { d: 'M42 72L50 20L58 72Z', f: 'E', s: 'D', w: 2.5 },
    { d: 'M33 72L40 74L35 77Z M67 72L60 74L65 77Z', f: 'D' }
  ] },
  // Bull: physical
  engine: { shield: '#064e3b', accent: '#6ee7b7', parts: [
    { d: 'M31 34L8 31L11 11L18 25L33 27Z M69 34L92 31L89 11L82 25L67 27Z', f: 'E' },
    { d: 'M32 26H68L75 42L71 60L64 83H36L29 60L25 42Z', f: 'E' },
    { d: 'M39 26L44 35L50 28L56 35L61 26Z', f: 'D' },
    { d: 'M27 42L44 46L43 48.5L27 45Z M73 42L56 46L57 48.5L73 45Z', f: 'D' },
    { d: 'M30 47L43 50L36 54Z M70 47L57 50L64 54Z', f: 'A', glint: true },
    { d: 'M39 70L45 72L41 75Z M61 70L55 72L59 75Z', f: 'D' },
    { d: 'M44.5 81a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0', s: 'A', w: 2.5 }
  ] },
  // Gorilla: goalkeeping
  keeper: { shield: '#78350f', accent: '#fcd34d', parts: [
    { d: 'M36 19H64L79 33L81 56L70 77L50 85L30 77L19 56L21 33Z', f: 'E' },
    { d: 'M22 40L50 33L78 40L76 47L50 41L24 47Z', f: 'D' },
    { d: 'M31 48L42 49.5L37 53Z M69 48L58 49.5L63 53Z', f: 'A', glint: true },
    { d: 'M33 54L41 68H59L67 54', s: 'D', w: 2 },
    { d: 'M44 57L48 62L44 63Z M56 57L52 62L56 63Z', f: 'D' },
    { d: 'M40 70H60L56 75H44Z', f: 'D' }
  ] }
};

/** Levels 1-5: the frame's metal (iron, bronze, silver, gold, and emerald trimmed with gold for Legend). */
const LEVELS: Record<number, { metal: string; width: number; trim?: string; gem: string }> = {
  1: { metal: '#7b8494', width: 4, gem: '#3ddc97' },
  2: { metal: '#b0703c', width: 5, gem: '#3ddc97' },
  3: { metal: '#d1d5db', width: 5, gem: '#3ddc97' },
  4: { metal: '#eab308', width: 5.5, gem: '#3ddc97' },
  5: { metal: '#2f9e6a', width: 5, trim: '#e6c77a', gem: '#f5e3a8' }
};
/** Where the 1-3 gems sit on the frame's top edge, for steps I, II and III. */
const GEMS: Record<number, [number, number][]> = {
  1: [[50, 3]],
  2: [[38, 6.2], [62, 6.2]],
  3: [[50, 3], [29, 8.6], [71, 8.6]]
};
const ROMAN = ['', 'I', 'II', 'III'];

/** "Core II" for a tier (1-15). */
export const tierName = (t: (key: string) => string, tier: number) =>
  `${t('level.' + Math.ceil(tier / 3))} ${ROMAN[((tier - 1) % 3) + 1]}`;

let nextId = 0;

/**
 * The crest players see instead of a rating. The animal shows what someone does best
 * (every one is a strength). The border and chevrons show the level, and are only drawn
 * when `level` is given: for the organizer, and for a player looking at themselves.
 */
@Component({
  selector: 'app-character',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', role: 'img', '[attr.aria-label]': 'label()' },
  template: `
    <svg class="crest" [attr.width]="size() * 16" [attr.height]="size() * 16" viewBox="-10 -4 120 120" aria-hidden="true">
      <path [attr.d]="shield" [attr.fill]="crest().shield" />
      <path [attr.d]="inner" fill="none" [attr.stroke]="crest().accent" stroke-opacity=".35" stroke-width="1.2" />
      <g transform="translate(50 52) scale(.84) translate(-50 -50)">
        @for (part of crest().parts; track $index) {
          <path [attr.d]="part.d" [attr.fill]="colour(part.f)" [attr.stroke]="part.s ? colour(part.s) : null" [attr.stroke-width]="part.w ?? null"
                stroke-linecap="round" stroke-linejoin="round" [class.c-glint]="part.glint" />
        }
      </g>
      @if (lvl() >= 4) {
        <clipPath [attr.id]="clipId"><path [attr.d]="shield" /></clipPath>
        <g [attr.clip-path]="'url(#' + clipId + ')'">
          <g class="c-shine" [class.c-fast]="lvl() === 5"><rect x="-34" y="-10" width="16" height="130" fill="#fff" opacity=".2" transform="skewX(-18)" /></g>
        </g>
      }
      @if (border().trim) {
        <path [attr.d]="shield" fill="none" [attr.stroke]="border().trim" [attr.stroke-width]="border().width + 3.5" stroke-linejoin="round" />
      }
      <path [attr.d]="shield" fill="none" [attr.stroke]="border().metal" [attr.stroke-width]="border().width" stroke-linejoin="round" />
      <!-- The step (I, II, III): gems set in the top of the frame. -->
      @for (g of gems(); track $index) {
        <g class="c-gem" [style.animation-delay]="$index * 0.35 + 's'">
          <path [attr.d]="'M' + g[0] + ' ' + (g[1] - 9) + 'l7.5 9-7.5 9-7.5-9Z'" [attr.fill]="border().gem" stroke="#fff" stroke-width="2" stroke-linejoin="round" />
          <path [attr.d]="'M' + g[0] + ' ' + (g[1] - 9) + 'l7.5 9h-15Z'" fill="#fff" opacity=".35" />
        </g>
      }
    </svg>`
})
export class CharacterComponent {
  private i18n = inject(I18n);
  style = input.required<PlayerStyle>();
  /** Width and height in rem. */
  size = input(3);
  /** 1-5 draws the level frame; 0 or nothing shows the crest alone. */
  level = input<number | null | undefined>(0);
  /** 1-15: the level frame plus its step as 1-3 gems (takes the place of `level`). */
  tier = input<number | null | undefined>(0);

  readonly shield = SHIELD;
  readonly inner = INNER;
  readonly clipId = `crest-${++nextId}`;

  crest = computed(() => CRESTS[this.style()] ?? CRESTS.playmaker);
  private t = computed(() => { const t = this.tier() ?? 0; return t >= 1 && t <= 15 ? Math.round(t) : 0; });
  lvl = computed(() => (this.t() ? Math.ceil(this.t() / 3) : LEVELS[this.level() ?? 0] ? this.level()! : 0));
  step = computed(() => (this.t() ? ((this.t() - 1) % 3) + 1 : 0));
  border = computed(() => LEVELS[this.lvl()] ?? { metal: '#334155', width: 2, gem: '' });
  gems = computed(() => GEMS[this.step()] ?? []);
  label = computed(() => this.i18n.t('style.' + this.style()) +
    (this.t() ? ` · ${tierName(k => this.i18n.t(k), this.t())}` : this.lvl() ? ` · ${this.i18n.t('level.' + this.lvl())}` : ''));

  colour(c?: 'E' | 'D' | 'A') {
    return c === 'E' ? LIGHT : c === 'D' ? DARK : c === 'A' ? this.crest().accent : 'none';
  }
}

/** Bright version of each style's colour, for text and backgrounds next to the crest. */
export const STYLE_COLOURS: Record<PlayerStyle, string> = {
  rocket: '#f97316', finisher: '#ef4444', playmaker: '#8b5cf6', wall: '#3b82f6', engine: '#10b981', keeper: '#f59e0b'
};
