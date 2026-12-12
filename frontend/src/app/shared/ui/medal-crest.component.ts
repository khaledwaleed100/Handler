import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BadgeKey } from '../../core/models';

/** One shape of a drawing. f = fill, s = stroke, w = stroke width. */
interface Part { d: string; f?: string; s?: string; w?: number }

const E = '#eef2f6';
const D = '#0b1220';
const GOLD = '#fbbf24';

/** Shapes as paths, so one template draws everything. */
const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const star = (x: number, y: number, r: number) => 'M' + Array.from({ length: 10 }, (_, i) => {
  const a = (-90 + i * 36) * Math.PI / 180;
  const rad = i % 2 ? r * 0.42 : r;
  return `${(x + rad * Math.cos(a)).toFixed(1)} ${(y + rad * Math.sin(a)).toFixed(1)}`;
}).join('L') + 'Z';
const pentagon = (x: number, y: number, r: number) => 'M' + Array.from({ length: 5 }, (_, i) => {
  const a = (-90 + i * 72) * Math.PI / 180;
  return `${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`;
}).join('L') + 'Z';
/** A football: white, with its pentagon and seams. */
const ball = (x: number, y: number, r: number): Part[] => [
  { d: circle(x, y, r), f: E, s: D, w: 1.5 },
  { d: pentagon(x, y, r * 0.48), f: D },
  { d: `M${x} ${y - r * 0.5}V${y - r}M${x + r * 0.48} ${y - r * 0.15}L${x + r * 0.95} ${y - r * 0.3}M${x - r * 0.48} ${y - r * 0.15}L${x - r * 0.95} ${y - r * 0.3}`, s: D, w: 1.5 }
];
const shirt = (dx: number, dy: number, scale: number, body: string, stripe: string): Part[] => {
  const p = (x: number, y: number) => `${(x * scale + dx).toFixed(1)} ${(y * scale + dy).toFixed(1)}`;
  return [
    { d: `M${p(36, 22)}L${p(20, 32)}L${p(27, 46)}L${p(34, 43)}L${p(34, 78)}L${p(66, 78)}L${p(66, 43)}L${p(73, 46)}L${p(80, 32)}L${p(64, 22)}Q${p(50, 34)} ${p(36, 22)}Z`, f: body, s: D, w: 1.5 },
    { d: `M${p(44, 33)}L${p(44, 77)}M${p(56, 33)}L${p(56, 77)}`, s: stripe, w: 4 * scale }
  ];
};
const calendar = (accent: string): Part[] => [
  { d: 'M22 28H78V80H22Z', f: E },
  { d: 'M22 28H78V42H22Z', f: accent },
  { d: 'M36 20V34M64 20V34', s: E, w: 5 }
];
const goalFrame: Part[] = [
  { d: 'M28 34V76M40 32V76M60 32V76M72 34V76M18 46H82M18 60H82', s: 'rgba(238,242,246,.35)', w: 1.5 },
  { d: 'M17 78V28H83V78', s: E, w: 4.5 }
];
const boot = (fill: string): Part[] => [
  { d: 'M22 30H44L50 46L76 54Q86 58 86 70H22Z', f: fill, s: D, w: 1.5 },
  { d: 'M22 62H86V70H22Z', f: E },
  { d: 'M29 70V79M43 70V79M62 70V79M77 70V79', s: E, w: 6 },
  { d: 'M40 40L50 37M44 47L55 44', s: D, w: 3 }
];

/** Each badge's shield colour (one per area of the game) and its football drawing. */
const ART: Record<BadgeKey, { shield: string; parts: Part[] }> = {
  // Attacking: red
  goals: { shield: '#7f1d1d', parts: [...goalFrame, ...ball(50, 62, 14)] },
  braces: { shield: '#7f1d1d', parts: [...ball(36, 58, 17), ...ball(65, 44, 17)] },
  hatTrick: { shield: '#7f1d1d', parts: [...ball(50, 34, 15), ...ball(33, 64, 15), ...ball(67, 64, 15)] },
  topScorer: { shield: '#7f1d1d', parts: [{ d: star(62, 24, 11), f: GOLD }, ...boot(GOLD)] },
  // Winning: bronze-gold
  wins: { shield: '#713f12', parts: [
    { d: 'M32 30H22Q22 48 37 50M68 30H78Q78 48 63 50', s: GOLD, w: 5 },
    { d: 'M30 24H70V40Q70 60 50 62Q30 60 30 40Z', f: GOLD },
    { d: 'M45 60H55V72H45Z', f: GOLD },
    { d: 'M34 72H66V80H34Z', f: E },
    { d: star(50, 40, 10), f: E }
  ] },
  winRun: { shield: '#713f12', parts: [
    { d: 'M52 16C64 32 76 40 72 60C70 74 60 84 50 84C38 84 28 74 28 60C28 48 38 44 38 30C47 37 50 44 50 50C57 43 56 30 52 16Z', f: '#fb923c' },
    { d: 'M50 52C59 60 62 68 59 74C55 82 43 82 41 73C40 66 46 62 50 52Z', f: '#fde047' }
  ] },
  unbeaten: { shield: '#713f12', parts: [
    { d: 'M20 32H80V78H20Z', f: E },
    { d: 'M20 47H80M20 62H80M40 32V47M62 32V47M31 47V62M52 47V62M70 47V62M40 62V78M62 62V78', s: '#713f12', w: 3 }
  ] },
  // Defending: blue
  cleanSheet: { shield: '#1e3a8a', parts: [
    { d: 'M31 84V60L19 47Q16 39 25 41L33 49V23Q38 16 43 23V44V17Q49 10 55 17V44V19Q61 12 66 19V46V29Q72 23 76 29V62L69 84Z', f: E, s: D, w: 1.5 },
    { d: 'M31 70H71V84H31Z', f: GOLD },
    { d: 'M43 30V46M55 27V46M66 31V46', s: D, w: 2 }
  ] },
  keeperMatches: { shield: '#1e3a8a', parts: [
    ...goalFrame,
    { d: circle(52, 41, 7), f: GOLD },
    { d: 'M27 40L44 55H60L75 40', s: E, w: 6.5 },
    { d: 'M52 53V66M42 78L52 64L62 78', s: E, w: 7 }
  ] },
  // Commitment: green
  matches: { shield: '#14532d', parts: shirt(0, 0, 1, E, '#16a34a') },
  streak: { shield: '#14532d', parts: [...calendar('#16a34a'), { d: 'M31 54L36 59L45 50M54 54L59 59L68 50M31 69L36 74L45 65M54 69L59 74L68 65', s: D, w: 3.5 }] },
  fullMonth: { shield: '#14532d', parts: [...calendar('#16a34a'), { d: star(50, 61, 15), f: GOLD, s: D, w: 1.5 }] },
  onTime: { shield: '#14532d', parts: [
    { d: 'M43 18H57M50 18V30M70 34L76 28', s: E, w: 6 },
    { d: circle(50, 56, 26), f: E },
    { d: circle(50, 56, 20), s: '#16a34a', w: 3 },
    { d: 'M50 56V40M50 56L63 63', s: D, w: 4.5 }
  ] },
  // Team spirit: purple
  duo: { shield: '#4c1d95', parts: [...shirt(-8, 6, 0.82, GOLD, D), ...shirt(27, 14, 0.82, E, '#7c3aed')] },
  kudos: { shield: '#4c1d95', parts: [
    { d: 'M20 48H33V80H20Z', f: GOLD },
    { d: 'M37 50L47 22Q58 20 56 34L53 45H74Q82 48 77 56Q82 63 74 66Q76 75 68 75Q67 81 59 80H37Z', f: E, s: D, w: 1.5 },
    { d: 'M59 56H74M59 66H72', s: D, w: 2 }
  ] },
  // One for each sticker, for getting it again and again.
  kudosSpirit: { shield: '#4c1d95', parts: [
    { d: 'M50 82C20 62 14 46 22 32C30 20 45 22 50 36C55 22 70 20 78 32C86 46 80 62 50 82Z', f: GOLD, s: D, w: 1.5 },
    { d: 'M32 36Q36 30 42 33', s: E, w: 4 }
  ] },
  kudosPass: { shield: '#4c1d95', parts: [
    { d: circle(46, 56, 28), f: E },
    { d: circle(46, 56, 19), f: '#dc2626' },
    { d: circle(46, 56, 10), f: E },
    { d: circle(46, 56, 4), f: '#dc2626' },
    { d: 'M46 56L76 26M68 22L76 26L80 34', s: GOLD, w: 5 }
  ] },
  kudosWorker: { shield: '#4c1d95', parts: [
    { d: 'M32 50H68', s: E, w: 8 },
    { d: 'M24 32H34V68H24ZM66 32H76V68H66Z', f: GOLD, s: D, w: 1.5 },
    { d: 'M14 40H22V60H14ZM78 40H86V60H78Z', f: E }
  ] },
  kudosJoker: { shield: '#4c1d95', parts: [
    { d: circle(50, 52, 30), f: GOLD, s: D, w: 1.5 },
    { d: 'M38 40V46M62 40V46', s: D, w: 6 },
    { d: 'M32 56Q50 82 68 56Z', f: D },
    { d: 'M40 68Q50 74 60 68Q50 64 40 68Z', f: '#f87171' }
  ] },
  quick: { shield: '#4c1d95', parts: [
    { d: 'M47 44L17 37V53L44 58Z', f: E },
    { d: circle(60, 58, 20), f: E },
    { d: circle(60, 58, 8), f: D },
    { d: 'M58 30V18M72 34L80 25M43 32L38 22', s: GOLD, w: 4.5 }
  ] },
  paid: { shield: '#4c1d95', parts: [
    { d: circle(50, 52, 29), f: GOLD },
    { d: circle(50, 52, 22), s: '#a16207', w: 3 },
    { d: 'M39 52L47 60L63 43', s: D, w: 6 }
  ] },
  // Form: teal
  potm: { shield: '#155e75', parts: [{ d: star(50, 30, 17), f: GOLD, s: D, w: 1.5 }, ...ball(50, 66, 17)] },
  rated7: { shield: '#155e75', parts: [
    { d: 'M22 30H78V74H22Z', f: E },
    { d: 'M32 40H50L39 66', s: D, w: 7 },
    { d: 'M56 52H72M64 44V60', s: '#0e7490', w: 6 }
  ] }
};

const SHIELD = 'M50 3L91 14V50Q91 81 50 97Q9 81 9 50V14Z';
/** 0 (not earned), then bronze, silver, gold, platinum, diamond, legend: [metal, its shade]. */
const METALS: [string, string][] = [['#64748b', '#475569'], ['#b0753c', '#7a4a20'], ['#d5dbe3', '#8b93a1'], ['#eab308', '#a16207'], ['#6fd3c4', '#2f8f83'], ['#62a8ff', '#2563c9'], ['#c084fc', '#7e22ce']];
const WING = [
  { d: 'M10 30C2 28-6 20-14 6C-3 9 6 15 12 22Z', shade: false },
  { d: 'M9 41C0 41-10 35-17 24C-5 24 4 28 11 33Z', shade: true },
  { d: 'M9 52C1 54-8 50-14 41C-4 40 3 43 10 47Z', shade: false }
];
const LEAVES: [number, number, number][] = [[4, 60, 100], [5, 68, 70], [9, 75, 80], [14, 82, 30], [21, 88, 60], [29, 93, 10], [38, 97, 40]];
const CROWN = 'M35 -1L31 -16L42 -8L50 -21L58 -8L69 -16L65 -1Z';

/**
 * A badge as a football crest: its own drawing on a shield, and a tier you can see at a glance.
 * Bronze is a plain rim, silver adds wings, gold a laurel, platinum a star, diamond a crown,
 * and legend a crown with a gold trim and a sparkle. Not earned yet: its colours, dimmed, with no ornaments.
 */
@Component({
  selector: 'app-medal-crest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', 'aria-hidden': 'true', '[class.mc-arrive]': 'arrive()' },
  template: `
    <svg viewBox="-18 -24 136 136" [style.width.rem]="size()" [style.height.rem]="size()" [style.opacity]="level() ? 1 : 0.55" overflow="visible">
      @if (level() >= 2) {
        @for (side of sides; track side) {
          <g [attr.transform]="side">
            <g class="mc-wing">@for (f of wing; track $index) { <path [attr.d]="f.d" [attr.fill]="f.shade ? metal()[1] : metal()[0]" /> }</g>
          </g>
        }
      }
      @if (level() >= 3) {
        @for (side of sides; track side) {
          <g class="mc-laurel" [attr.transform]="side">
            @for (l of leaves; track $index) {
              <ellipse rx="4.8" ry="2.3" [attr.transform]="'translate(' + l[0] + ' ' + l[1] + ') rotate(' + l[2] + ')'" [attr.fill]="$even ? metal()[0] : metal()[1]" />
            }
          </g>
        }
      }
      <g class="mc-body">
      <path [attr.d]="shield" [attr.fill]="art().shield" />
      <g transform="translate(50 52) scale(.82) translate(-50 -50)">
        @for (p of art().parts; track $index) {
          <path [attr.d]="p.d" [attr.fill]="p.f ?? 'none'" [attr.stroke]="p.s ?? null" [attr.stroke-width]="p.w ?? null" stroke-linecap="round" stroke-linejoin="round" />
        }
      </g>
      @if (level() === 6) { <path [attr.d]="shield" fill="none" stroke="#fde68a" stroke-width="10" stroke-linejoin="round" /> }
      <path [attr.d]="shield" fill="none" [attr.stroke]="metal()[0]" stroke-width="5.5" stroke-linejoin="round" />
      </g>
      <g class="mc-top">
      @if (level() === 4) { <path [attr.d]="topStar" fill="#ffd84d" stroke="#7a5200" stroke-width="1.5" stroke-linejoin="round" /> }
      @if (level() >= 5) {
        <path [attr.d]="crown" fill="#eab308" stroke="#7a5200" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M35 -4H65V2H35Z" fill="#a16207" />
      }
      @if (level() === 6) { <path d="M92 -16L95 -8L103 -5L95 -2L92 6L89 -2L81 -5L89 -8Z" fill="#fff" /> }
      </g>
    </svg>`
})
export class MedalCrestComponent {
  key = input.required<BadgeKey>();
  /** 0 not earned, 1 bronze to 6 legend. */
  tier = input<number>(0);
  /** Width and height in rem, ornaments included. */
  size = input(3);
  /** Play its arrival: just earned, or just opened. */
  arrive = input(false);

  readonly shield = SHIELD;
  readonly wing = WING;
  readonly leaves = LEAVES;
  readonly crown = CROWN;
  readonly topStar = star(50, -8, 13);
  readonly sides = ['translate(0 0)', 'translate(100 0) scale(-1 1)'];

  level = computed(() => Math.max(0, Math.min(6, Math.round(this.tier() || 0))));
  art = computed(() => ART[this.key()]);
  metal = computed(() => METALS[this.level()]);
}
