import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Sticker } from '../../core/models';

/** One shape: f = fill, s = line colour, w = line width, cut = part of the sticker's white cut-out edge. */
interface Part { d: string; f?: string; s?: string; w?: number; cut?: boolean }

const INK = '#17251f', WHITE = '#fffdf7', GOLD = '#f7b92c', GREEN = '#1f9a63', RED = '#ef5350', TEAR = '#4cb8f0';
const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const pentagon = (x: number, y: number, r: number, turn = 0) => 'M' + Array.from({ length: 5 }, (_, i) => {
  const a = (-90 + turn + i * 72) * Math.PI / 180;
  return `${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`;
}).join('L') + 'Z';
/** A football: its middle patch, the seams, and the patches cut off by its edge. */
const football = (x: number, y: number, r: number): Part[] => [
  { d: circle(x, y, r), f: WHITE, s: INK, w: 2.4, cut: true },
  { d: pentagon(x, y, r * 0.4), f: INK, s: INK, w: 1 },
  { d: Array.from({ length: 5 }, (_, i) => {
    const a = (-90 + i * 72) * Math.PI / 180, at = (k: number, turn = 0) => `${(x + r * k * Math.cos(a + turn)).toFixed(1)} ${(y + r * k * Math.sin(a + turn)).toFixed(1)}`;
    return `M${at(0.4)}L${at(0.72)}M${at(0.96, -0.3)}L${at(0.7)}L${at(0.96, 0.3)}Z`;
  }).join(''), f: INK, s: INK, w: 1.6 }
];

const ART: Record<Sticker, Part[]> = {
  // Great spirit: a big warm heart with the game at the middle of it.
  spirit: [
    { d: 'M32 57C12 43 5 33 7 21C9 10 25 6 32 18C39 6 55 10 57 21C59 33 52 43 32 57Z', f: GOLD, s: INK, w: 2.6, cut: true },
    { d: 'M13 24C13 18 17 15 21 15', s: WHITE, w: 4 },
    ...football(32, 33, 11).map(p => ({ ...p, cut: false }))
  ],
  // Best pass: the ball on its way, curling round to where it's meant to go.
  pass: [
    { d: 'M22 47C20 27 30 14 46 14', s: INK, w: 11, cut: true },
    { d: 'M43 3L60 14.5L43 26Z', f: GREEN, s: INK, w: 2.6, cut: true },
    { d: 'M22 47C20 27 30 14 45 14', s: GREEN, w: 6.4 },
    { d: 'M28 24C32 18 38 15.5 44 15', s: '#8fe3b9', w: 2 },
    ...football(22, 44, 15)
  ],
  // Hardest worker: the shirt that ran all night, charged with a bolt, sweat flying.
  worker: [
    { d: 'M22 13L6 21L11 35L18 32V57H46V32L53 35L58 21L42 13C39 20 25 20 22 13Z', f: GREEN, s: INK, w: 2.6, cut: true },
    { d: 'M22 13C25 20 39 20 42 13', s: WHITE, w: 2.6 },
    { d: 'M35 22L23 40H31L28 53L42 34H33.5Z', f: GOLD, s: INK, w: 2.2 },
    { d: 'M10 3C14 8 14 11 10 12C6 11 6 8 10 3ZM54 2C58 7 58 10.5 54 11.5C50 10.5 50 7 54 2Z', f: TEAR, s: INK, w: 1.8, cut: true }
  ],
  // Made us laugh: laughing until it cries.
  joker: [
    { d: circle(32, 32, 25), f: GOLD, s: INK, w: 2.6, cut: true },
    { d: 'M14 25C15 17 20 13 26 12', s: '#ffe08a', w: 4 },
    { d: 'M17 28Q22 20 27 28M37 28Q42 20 47 28', s: INK, w: 3.6 },
    { d: 'M16 35H48C47 47 40 52 32 52C24 52 17 47 16 35Z', f: '#5a1f1e', s: INK, w: 2.4 },
    { d: 'M18.5 36.200H45.5L44 41H20Z', f: WHITE },
    { d: 'M23 48.5C26 43.5 38 43.5 41 48.5C36 51.5 28 51.5 23 48.5Z', f: RED },
    { d: 'M12 30C6 36 3 41 7 44C11 46 14 40 12 30ZM52 30C58 36 61 41 57 44C53 46 50 40 52 30Z', f: TEAR, s: INK, w: 1.8, cut: true }
  ]
};

/**
 * A kudos sticker, drawn by the app with a white cut-out edge like a real one, so it looks the same
 * on every phone (emoji don't).   <app-sticker name="pass" [size]="2.5" />
 */
@Component({
  selector: 'app-sticker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticker', '[style.width.rem]': 'size()', '[style.height.rem]': 'size()' },
  template: `
    <svg viewBox="-2 -3 68 68" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
      @for (p of parts(); track $index) {
        @if (p.cut) { <path [attr.d]="p.d" fill="#fff" stroke="#fff" [attr.stroke-width]="(p.w || 0) + 5" [style.fill]="p.f ? '#fff' : 'none'" /> }
      }
      @for (p of parts(); track $index) {
        <path [attr.d]="p.d" [attr.fill]="p.f || 'none'" [attr.stroke]="p.s || 'none'" [attr.stroke-width]="p.w || 0" />
      }
    </svg>`
})
export class StickerMarkComponent {
  name = input.required<Sticker>();
  /** In rem. */
  size = input(2.5);
  parts = computed(() => ART[this.name()]);
}
