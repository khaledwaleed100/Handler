import { FIGURE_FIELDS, FIGURE_OPTIONS, FIGURE_VERSION, Figure } from './figure-options';

/** A small, fixed way to turn text into a number (same text, same number, on every phone). */
const hash = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
};

/** A stream of numbers from a seed (mulberry32): the same seed always gives the same stream. */
const stream = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * An avatar for someone who hasn't made one: the same one every time for the same player id, so
 * line-ups look complete from day one. Men's styles only; about 4 in 10 have a beard, and the pose is one of a few relaxed ones;
 * a player who makes their own avatar replaces it.
 */
export const figureFromId = (id: string): Figure => {
  const next = stream(hash(`avatar:${id}`));
  const pick = <K extends keyof typeof FIGURE_OPTIONS>(field: K, weights?: number[]): (typeof FIGURE_OPTIONS)[K][number] => {
    const list = FIGURE_OPTIONS[field] as readonly string[];
    const w = weights ?? list.map(() => 1);
    const total = w.reduce((a, b) => a + b, 0);
    let r = next() * total;
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r < 0) return list[i] as (typeof FIGURE_OPTIONS)[K][number]; }
    return list[list.length - 1] as (typeof FIGURE_OPTIONS)[K][number];
  };
  const figure = { v: FIGURE_VERSION } as Record<string, string | number>;
  for (const field of FIGURE_FIELDS) {
    if (field === 'beard') figure[field] = pick('beard', [12, 4, 3, 2, 1]);
    // Weights follow FIGURE_OPTIONS.hair: none, buzz, crew, fade, quiff, sidepart, slick, curly, afro, mohawk.
    else if (field === 'hair') figure[field] = pick('hair', [1, 2, 3, 3, 2, 3, 2, 2, 1, 1]);
    else if (field === 'pose') figure[field] = pick('pose', [3, 3, 2, 1, 0, 2, 0, 0]);   // stand, arms, ball, thumbs, hips: never keeper, point or celebrate
    else figure[field] = pick(field);
  }
  return figure as unknown as Figure;
};
