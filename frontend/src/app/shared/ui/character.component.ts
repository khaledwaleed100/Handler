import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { PlayerStyle } from '../../core/models';

/** One shape of a crest. f = fill, s = stroke: E light, D dark, A the style's accent. */
interface Part { d: string; f?: 'E' | 'D' | 'A'; s?: 'D' | 'A'; w?: number; glint?: boolean }

const SHIELD = 'M50 3L91 14V50Q91 81 50 97Q9 81 9 50V14Z';
const INNER = 'M50 9L85 18.5V50Q85 77 50 90.5Q15 77 15 50V18.5Z';
const LIGHT = '#eef2f6';
const DARK = '#0b1220';

/** Heads are symmetrical, so only the left half of a shape is written out: this draws it and its mirror image. */
const poly = (pts: number[][]) => 'M' + pts.map(p => p.join(' ')).join('L') + 'Z';
const pair = (pts: number[][]) => poly(pts) + poly(pts.map(([x, y]) => [100 - x, y]));

/** Each playing style is a club-style crest: an animal head on a shield. */
const CRESTS: Record<PlayerStyle, { shield: string; accent: string; parts: Part[] }> = {
  // Stallion: pace
  rocket: { shield: '#7c2d12', accent: '#fb923c', parts: [
    { d: pair([[34, 25], [20, 34], [18, 56], [26, 73], [35, 66], [35, 40]]), f: 'A' },
    { d: pair([[37, 25], [33, 8], [47, 20]]), f: 'E' },
    { d: pair([[38, 22], [36, 13], [44, 20]]), f: 'D' },
    { d: 'M36 24L50 19L64 24L68 42L62 62L58 80L50 87L42 80L38 62L32 42Z', f: 'E' },
    { d: 'M50 19L55 31L50 46L45 31Z', f: 'D' },
    { d: pair([[33, 41], [45, 43], [44, 45], [34, 44]]), f: 'D' },
    { d: pair([[35, 44], [44, 46], [40, 50]]), f: 'A', glint: true },
    { d: pair([[44, 77], [47, 75], [46, 81]]), f: 'D' },
    { d: 'M44 85H56', s: 'D', w: 2 }
  ] },
  // Cobra: attack
  finisher: { shield: '#7f1d1d', accent: '#f87171', parts: [
    { d: 'M50 10L72 16L88 34L84 58L70 76L56 86L50 90L44 86L30 76L16 58L12 34L28 16Z', f: 'A' },
    { d: pair([[18, 44], [34, 40], [36, 46], [19, 51]]), f: 'E' },
    { d: pair([[22, 58], [36, 54], [38, 60], [26, 66]]), f: 'E' },
    { d: 'M50 24L65 33L69 52L60 71L50 77L40 71L31 52L35 33Z', f: 'D' },
    { d: pair([[37, 43], [48, 47], [41, 53]]), f: 'E', glint: true },
    { d: pair([[46, 58], [48, 58], [47, 62]]), f: 'A' },
    { d: pair([[43, 69], [46, 69], [44.5, 82]]), f: 'E' },
    { d: 'M50 73L47 87L50 82L53 87Z', f: 'A' }
  ] },
  // Stag: passing
  playmaker: { shield: '#4c1d95', accent: '#c4b5fd', parts: [
    { d: 'M40 30L30 16L24 8M30 16L20 14M34 22L22 24M26 12L24 4M60 30L70 16L76 8M70 16L80 14M66 22L78 24M74 12L76 4', s: 'A', w: 3.2 },
    { d: pair([[34, 38], [20, 34], [32, 47]]), f: 'E' },
    { d: 'M50 28L66 34L70 52L62 72L50 85L38 72L30 52L34 34Z', f: 'E' },
    { d: 'M50 30L53 42L50 52L47 42Z', f: 'D' },
    { d: pair([[34, 44], [46, 46], [45, 48], [35, 47]]), f: 'D' },
    { d: pair([[36, 47], [45, 49], [40, 53]]), f: 'A', glint: true },
    { d: 'M45 76H55L50 85Z', f: 'D' }
  ] },
  // Elephant: defence
  wall: { shield: '#1e3a8a', accent: '#93c5fd', parts: [
    { d: pair([[31, 32], [10, 30], [7, 52], [18, 71], [32, 62]]), f: 'E' },
    { d: pair([[28, 38], [16, 38], [14, 52], [22, 63], [30, 56]]), f: 'A' },
    { d: 'M50 20L68 26L74 44L70 62L60 72L58 86L50 91L42 86L40 72L30 62L26 44L32 26Z', f: 'E' },
    { d: 'M44 52H56M44 62H56M44 72H56', s: 'D', w: 2 },
    { d: pair([[33, 44], [42, 45], [38, 50]]), f: 'D' },
    { d: pair([[39, 72], [31, 88], [27, 83], [34, 68]]), f: 'A' }
  ] },
  // Gorilla: physical
  engine: { shield: '#064e3b', accent: '#6ee7b7', parts: [
    { d: 'M36 19H64L79 33L81 56L70 77L50 85L30 77L19 56L21 33Z', f: 'E' },
    { d: 'M22 40L50 33L78 40L76 47L50 41L24 47Z', f: 'D' },
    { d: 'M31 48L42 49.5L37 53Z M69 48L58 49.5L63 53Z', f: 'A', glint: true },
    { d: 'M33 54L41 68H59L67 54', s: 'D', w: 2 },
    { d: 'M44 57L48 62L44 63Z M56 57L52 62L56 63Z', f: 'D' },
    { d: 'M40 70H60L56 75H44Z', f: 'D' }
  ] },
  // Octopus: goalkeeping
  keeper: { shield: '#78350f', accent: '#fcd34d', parts: [
    { d: pair([[26, 54], [14, 66], [12, 82], [21, 88], [24, 74], [33, 63]]), f: 'A' },
    { d: pair([[37, 58], [32, 74], [37, 90], [45, 88], [44, 72], [44, 60]]), f: 'A' },
    { d: 'M50 10L70 18L82 36L78 56L66 62L34 62L22 56L18 36L30 18Z', f: 'A' },
    { d: pair([[22, 78], [25, 78], [24, 82]]), f: 'E' },
    { d: pair([[36, 78], [39, 78], [38, 82]]), f: 'E' },
    { d: 'M26 44a10 10 0 1 0 20 0a10 10 0 1 0-20 0M54 44a10 10 0 1 0 20 0a10 10 0 1 0-20 0', f: 'E' },
    { d: 'M32 44a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M59 44a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0', f: 'D' },
    { d: 'M45 56L55 56L50 66Z', f: 'D' },
    { d: pair([[28, 22], [36, 20], [33, 28]]), f: 'E' }
  ] },
  // Falcon: pace + attack
  falcon: { shield: '#0e7490', accent: '#67e8f9', parts: [
    { d: 'M50 14L68 20L80 34L78 52L66 66L50 72L34 66L22 52L20 34L32 20Z', f: 'E' },
    { d: 'M50 14L68 20L80 34L71 38L50 31L29 38L20 34L32 20Z', f: 'D' },
    { d: pair([[27, 44], [44, 46], [43, 50], [28, 49]]), f: 'D' },
    { d: pair([[31, 43], [43, 45], [38, 49]]), f: 'A', glint: true },
    { d: pair([[37, 52], [44, 53], [43, 71], [36, 60]]), f: 'D' },
    { d: 'M42 51L58 51L56 64L50 84L44 64Z', f: 'A' },
    { d: pair([[46, 55], [49, 55], [48, 60]]), f: 'D' }
  ] },
  // Panther: pace with passing, defence or strength. A dark head, so it reads differently from the rest.
  panther: { shield: '#831843', accent: '#f9a8d4', parts: [
    { d: pair([[24, 38], [24, 17], [40, 27]]), f: 'D' },
    { d: pair([[28, 33], [28, 23], [36, 28]]), f: 'A' },
    { d: 'M50 22L68 26L78 40L74 60L62 74L50 80L38 74L26 60L22 40L32 26Z', f: 'D' },
    { d: pair([[28, 44], [45, 49], [36, 53]]), f: 'A', glint: true },
    { d: 'M41 60H59L56 70L50 75L44 70Z', f: 'E' },
    { d: 'M45 58H55L50 64Z', f: 'D' },
    { d: pair([[24, 62], [38, 62], [36, 64]]), f: 'E' }
  ] },
  // Wolf: attack + passing, passing + strength
  wolf: { shield: '#334155', accent: '#cbd5e1', parts: [
    { d: pair([[25, 42], [26, 11], [45, 29]]), f: 'E' },
    { d: pair([[29, 36], [29, 20], [39, 30]]), f: 'D' },
    { d: 'M50 24L65 29L77 41L73 58L61 71L55 83L50 87L45 83L39 71L27 58L23 41L35 29Z', f: 'E' },
    { d: 'M50 25L54 38L50 46L46 38Z', f: 'D' },
    { d: pair([[28, 45], [44, 49], [42, 52], [29, 49]]), f: 'D' },
    { d: pair([[31, 49], [43, 51], [37, 54]]), f: 'A', glint: true },
    { d: pair([[22, 54], [12, 61], [26, 63]]), f: 'D' },
    { d: 'M44 76H56L50 83Z', f: 'D' }
  ] },
  // Tiger: attack with defence or strength
  tiger: { shield: '#c2410c', accent: '#fdba74', parts: [
    { d: pair([[24, 33], [21, 15], [39, 24]]), f: 'E' },
    { d: pair([[26, 29], [25, 20], [34, 25]]), f: 'D' },
    { d: 'M50 22L70 24L82 40L80 60L66 78L50 83L34 78L20 60L18 40L30 24Z', f: 'E' },
    { d: 'M48 22H52L51.5 36H48.5Z', f: 'D' },
    { d: pair([[39, 23], [43, 23.5], [45, 33], [41, 32]]), f: 'D' },
    { d: pair([[18, 46], [32, 50], [19, 53]]), f: 'D' },
    { d: pair([[21, 59], [33, 58], [25, 66]]), f: 'D' },
    { d: pair([[29, 43], [44, 47], [43, 49], [29, 46]]), f: 'D' },
    { d: pair([[31, 47], [43, 50], [37, 53]]), f: 'A', glint: true },
    { d: 'M44 61H56L50 68Z', f: 'D' },
    { d: 'M50 68V74M43 76L50 73L57 76', s: 'D', w: 2 }
  ] },
  // Owl: passing + defence
  owl: { shield: '#4d7c0f', accent: '#bef264', parts: [
    { d: pair([[30, 26], [24, 9], [42, 20]]), f: 'D' },
    { d: 'M50 18L70 24L81 40L78 62L66 78L50 85L34 78L22 62L19 40L30 24Z', f: 'E' },
    { d: 'M24 47a13 13 0 1 0 26 0a13 13 0 1 0-26 0M50 47a13 13 0 1 0 26 0a13 13 0 1 0-26 0', f: 'D' },
    { d: 'M30 47a7 7 0 1 0 14 0a7 7 0 1 0-14 0M56 47a7 7 0 1 0 14 0a7 7 0 1 0-14 0', f: 'A', glint: true },
    { d: 'M34.5 47a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M60.5 47a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0', f: 'D' },
    { d: 'M46 56L54 56L50 69Z', f: 'A' },
    { d: 'M34 76L50 82L66 76', s: 'D', w: 2 }
  ] },
  // Bear: defence + strength
  bear: { shield: '#7c3f2a', accent: '#fdba74', parts: [
    { d: pair([[22, 34], [19, 22], [27, 14], [38, 17], [40, 30]]), f: 'E' },
    { d: pair([[26, 29], [25, 23], [29, 19], [35, 21], [36, 28]]), f: 'D' },
    { d: 'M50 24L68 26L80 38L83 58L71 75L50 82L29 75L17 58L20 38L32 26Z', f: 'E' },
    { d: 'M37 56L63 56L65 68L57 77L43 77L35 68Z', f: 'A' },
    { d: 'M43 58H57L50 67Z', f: 'D' },
    { d: 'M50 67V72M44 75L50 72L56 75', s: 'D', w: 2 },
    { d: pair([[29, 44], [35, 42], [36, 48], [30, 49]]), f: 'D' }
  ] },
  // Lion: strong at everything
  lion: { shield: '#a16207', accent: '#fde047', parts: [
    { d: 'M50 8L58 16L70 12L72 24L84 26L80 38L90 48L80 58L84 70L72 74L68 86L56 82L50 92L44 82L32 86L28 74L16 70L20 58L10 48L20 38L16 26L28 24L30 12L42 16Z', f: 'A' },
    { d: pair([[30, 32], [27, 22], [38, 27]]), f: 'E' },
    { d: 'M50 26L66 32L73 48L67 66L56 76L50 79L44 76L33 66L27 48L34 32Z', f: 'E' },
    { d: pair([[34, 40], [46, 45], [46, 47], [34, 44]]), f: 'D' },
    { d: pair([[36, 46], [45, 48], [40, 52]]), f: 'A', glint: true },
    { d: 'M44 58H56L50 66Z', f: 'D' },
    { d: 'M50 66V71M43 73L50 70L57 73', s: 'D', w: 2 }
  ] },
  // Greyhound: pace + defence
  greyhound: { shield: '#0369a1', accent: '#7dd3fc', parts: [
    { d: pair([[38, 24], [22, 20], [28, 42], [38, 38]]), f: 'A' },
    { d: 'M50 14L62 22L66 40L60 58L56 76L50 87L44 76L40 58L34 40L38 22Z', f: 'E' },
    { d: 'M50 16L53 32L50 42L47 32Z', f: 'D' },
    { d: pair([[36, 38], [45, 40], [41, 45]]), f: 'D' },
    { d: pair([[38, 39], [44, 41], [41, 43]]), f: 'A', glint: true },
    { d: 'M45 80H55L50 88Z', f: 'D' },
    { d: pair([[30, 62], [38, 60], [36, 70]]), f: 'D' }
  ] },
  // Buffalo: pace + strength
  buffalo: { shield: '#3f3f46', accent: '#d4d4d8', parts: [
    { d: pair([[31, 38], [12, 36], [5, 20], [17, 24], [25, 31], [35, 32]]), f: 'A' },
    { d: pair([[29, 44], [17, 48], [29, 53]]), f: 'D' },
    { d: 'M50 26L68 30L74 46L70 66L60 80L50 84L40 80L30 66L26 46L32 30Z', f: 'E' },
    { d: 'M37 25L50 17L63 25L57 36L50 31L43 36Z', f: 'D' },
    { d: 'M38 62H62L60 78L50 83L40 78Z', f: 'D' },
    { d: pair([[43, 68], [46, 68], [45, 73]]), f: 'E' },
    { d: pair([[33, 43], [44, 44], [43, 47], [34, 46]]), f: 'D' },
    { d: pair([[35, 46], [43, 47], [39, 51]]), f: 'A', glint: true }
  ] },
  // Shark: attack + strength
  shark: { shield: '#1e293b', accent: '#fb7185', parts: [
    { d: 'M50 6L59 25L41 25Z', f: 'E' },
    { d: 'M50 22L72 30L82 48L74 66L50 76L26 66L18 48L28 30Z', f: 'E' },
    { d: pair([[26, 43], [44, 47], [43, 49], [27, 46]]), f: 'D' },
    { d: pair([[29, 46], [42, 49], [35, 53]]), f: 'A', glint: true },
    { d: 'M21 53L25 62M26 52L30 61M79 53L75 62M74 52L70 61', s: 'D', w: 2 },
    { d: 'M31 60H69L61 72H39Z', f: 'D' },
    { d: 'M33 60L36 65L39 60L42 65L45 60L48 65L51 60L54 65L57 60L60 65L63 60L66 65L67 60Z', f: 'E' }
  ] },
  // Orca: passing + strength
  orca: { shield: '#134e4a', accent: '#5eead4', parts: [
    { d: 'M50 6L58 24L42 24Z', f: 'D' },
    { d: 'M50 18L70 24L82 42L78 62L64 76L50 80L36 76L22 62L18 42L30 24Z', f: 'D' },
    { d: pair([[45, 45], [31, 37], [21, 36], [25, 46], [40, 51]]), f: 'E' },
    { d: pair([[40, 49], [46, 49], [43, 54]]), f: 'A', glint: true },
    { d: 'M25 62L50 69L75 62L64 76L50 82L36 76Z', f: 'E' },
    { d: 'M34 65Q50 73 66 65', s: 'D', w: 2 }
  ] }
};

/**
 * Levels 1-5 change the shape of the crest, not just its frame: a plain shield, then wings, then a laurel
 * wreath, then a gold star above it, and at the top a crown. Each level has its own metal (iron, bronze,
 * silver, gold; emerald trimmed with gold for Legend) with a darker and a lighter shade for the feathers.
 */
interface Metal { metal: string; dark: string; light: string; width: number; trim?: string }
const LEVELS: Record<number, Metal> = {
  1: { metal: '#7b8494', dark: '#4a5160', light: '#aab2c0', width: 4 },
  2: { metal: '#b0703c', dark: '#7a4620', light: '#dca36c', width: 5 },
  3: { metal: '#d1d5db', dark: '#8b93a1', light: '#f4f6f9', width: 5 },
  4: { metal: '#eab308', dark: '#a16207', light: '#fde68a', width: 5.5 },
  5: { metal: '#2f9e6a', dark: '#14633f', light: '#6be3a8', width: 5, trim: '#e6c77a' }
};
const GOLD = { metal: '#eab308', dark: '#a16207', light: '#fde68a' };

/** The left wing, three feathers sweeping up and out from the shield; the right wing is its mirror image. */
const WING: { d: string; tone: 'light' | 'metal' | 'dark' }[] = [
  { d: 'M10 30C2 28-6 20-14 6C-3 9 6 15 12 22Z', tone: 'light' },
  { d: 'M9 41C0 41-10 35-17 24C-5 24 4 28 11 33Z', tone: 'metal' },
  { d: 'M9 52C1 54-8 50-14 41C-4 40 3 43 10 47Z', tone: 'dark' }
];
/** Laurel leaves along the left side of the shield: x, y, angle. */
const LEAVES: [number, number, number][] = [[4, 60, 100], [5, 68, 70], [9, 75, 80], [14, 82, 30], [21, 88, 60], [29, 93, 10], [38, 97, 40]];
const SIDES = [{ id: 'l', t: null }, { id: 'r', t: 'translate(100 0) scale(-1 1)' }];

/** Steps I, II and III: one to three stars set on the shield's top rim. */
const STARS: Record<number, [number, number][]> = {
  1: [[50, 4]],
  2: [[41, 5.6], [59, 5.6]],
  3: [[31, 9], [50, 3.6], [69, 9]]
};
const starPath = (cx: number, cy: number, r: number) =>
  'M' + Array.from({ length: 10 }, (_, i) => {
    const a = (-90 + i * 36) * Math.PI / 180;
    const rad = i % 2 ? r * 0.42 : r;
    return `${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`;
  }).join('L') + 'Z';
const STAR_SMALL = 6.6;
const STAR_CREST = starPath(50, -11, 12);
const CROWN = 'M35 -1L31 -16L42 -8L50 -21L58 -8L69 -16L65 -1Z';
const CROWN_BAND = 'M35 -4H65V2H35Z';

const ROMAN = ['', 'I', 'II', 'III'];

/** "Core II" for a tier (1-15). */
export const tierName = (t: (key: string) => string, tier: number) =>
  `${t('level.' + Math.ceil(tier / 3))} ${ROMAN[((tier - 1) % 3) + 1]}`;

let nextId = 0;

/**
 * The crest players see instead of a rating. The animal shows what someone does best, or the two things
 * they do best together (every one is a strength). The shield's shape shows the level, and is only drawn
 * when `level` or `tier` is given: for the organizer, and for a player looking at themselves.
 */
@Component({
  selector: 'app-character',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', role: 'img', '[attr.aria-label]': 'label()' },
  template: `
    <svg class="crest" [attr.width]="size() * 16" [attr.height]="size() * 16" viewBox="-18 -24 136 136" aria-hidden="true">
      @if (lvl() >= 2) {
        @for (side of sides; track side.id) {
          <g [attr.transform]="side.t">
            @for (f of wing; track $index) { <path class="c-wing" [attr.d]="f.d" [attr.fill]="tone(f.tone)" [style.--k]="$index" /> }
          </g>
        }
      }
      @if (lvl() >= 3) {
        @for (side of sides; track side.id) {
          <g [attr.transform]="side.t">
            @for (l of leaves; track $index) {
              <!-- The leaf is placed and turned by its group, so its own entrance animation can scale it in place. -->
              <g [attr.transform]="'translate(' + l[0] + ' ' + l[1] + ') rotate(' + l[2] + ')'">
                <ellipse class="c-leaf" cx="0" cy="0" rx="4.8" ry="2.3" [attr.fill]="$even ? border().metal : border().light" [style.--k]="$index" />
              </g>
            }
          </g>
        }
      }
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
      <!-- The step (I, II, III): one to three stars set on the top of the rim. -->
      @for (s of stars(); track $index) {
        <path class="c-star" [attr.d]="starAt(s[0], s[1])" fill="#ffd84d" stroke="#7a5200" stroke-width="1.1" stroke-linejoin="round" [style.--k]="$index" />
      }
      @if (lvl() === 4) {
        <path class="c-crown" [attr.d]="starCrest" [attr.fill]="gold.metal" stroke="#7a5200" stroke-width="1.2" stroke-linejoin="round" />
        <path class="c-crown" [attr.d]="starCrest" [attr.fill]="gold.light" opacity=".45" transform="translate(-1.2 -1.2) scale(.9) translate(5.5 -1)" />
      }
      @if (lvl() === 5) {
        <path class="c-crown" [attr.d]="crown" [attr.fill]="gold.metal" stroke="#7a5200" stroke-width="1.2" stroke-linejoin="round" />
        <path class="c-crown" [attr.d]="crownBand" [attr.fill]="gold.dark" />
        @for (x of [31, 50, 69]; track x) { <circle class="c-crown" [attr.cx]="x" [attr.cy]="x === 50 ? -21 : -16" r="2.6" [attr.fill]="gold.light" stroke="#7a5200" stroke-width="1" /> }
        <path class="c-sparkle" d="M50 -29L52 -24L57 -22L52 -20L50 -15L48 -20L43 -22L48 -24Z" fill="#fff" />
      }
    </svg>`
})
export class CharacterComponent {
  private i18n = inject(I18n);
  style = input.required<PlayerStyle>();
  /** Width and height in rem. */
  size = input(3);
  /** 1-5 draws the level's shape; 0 or nothing shows the crest alone. */
  level = input<number | null | undefined>(0);
  /** 1-15: the level's shape plus its step as 1-3 stars (takes the place of `level`). */
  tier = input<number | null | undefined>(0);

  readonly shield = SHIELD;
  readonly inner = INNER;
  readonly wing = WING;
  readonly leaves = LEAVES;
  readonly sides = SIDES;
  readonly gold = GOLD;
  readonly starCrest = STAR_CREST;
  readonly crown = CROWN;
  readonly crownBand = CROWN_BAND;
  readonly clipId = `crest-${++nextId}`;

  crest = computed(() => CRESTS[this.style()] ?? CRESTS.playmaker);
  private t = computed(() => { const t = this.tier() ?? 0; return t >= 1 && t <= 15 ? Math.round(t) : 0; });
  lvl = computed(() => (this.t() ? Math.ceil(this.t() / 3) : LEVELS[this.level() ?? 0] ? this.level()! : 0));
  step = computed(() => (this.t() ? ((this.t() - 1) % 3) + 1 : 0));
  border = computed<Metal & { trim?: string }>(() => LEVELS[this.lvl()] ?? { metal: '#334155', dark: '#1e293b', light: '#64748b', width: 3.5 });
  stars = computed(() => STARS[this.step()] ?? []);
  label = computed(() => this.i18n.t('style.' + this.style()) +
    (this.t() ? ` · ${tierName(k => this.i18n.t(k), this.t())}` : this.lvl() ? ` · ${this.i18n.t('level.' + this.lvl())}` : ''));

  colour(c?: 'E' | 'D' | 'A') {
    return c === 'E' ? LIGHT : c === 'D' ? DARK : c === 'A' ? this.crest().accent : 'none';
  }
  /** A feather's colour: lightest at the top, darkest at the bottom; Legend's top feathers are gold. */
  tone(t: 'light' | 'metal' | 'dark') {
    const m = this.border();
    return t === 'light' && m.trim ? m.trim : m[t];
  }
  starAt = (cx: number, cy: number) => starPath(cx, cy, STAR_SMALL);
}

/** Bright version of each style's colour, for text and backgrounds next to the crest. */
export const STYLE_COLOURS: Record<PlayerStyle, string> = {
  rocket: '#f97316', finisher: '#ef4444', playmaker: '#8b5cf6', wall: '#3b82f6', engine: '#10b981', keeper: '#f59e0b',
  greyhound: '#38bdf8', buffalo: '#a1a1aa', shark: '#fb7185', orca: '#2dd4bf', falcon: '#06b6d4', panther: '#ec4899', wolf: '#94a3b8', tiger: '#ea580c', owl: '#84cc16', bear: '#c2845a', lion: '#eab308'
};
