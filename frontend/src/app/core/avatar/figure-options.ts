/**
 * The 3D avatar's choices. Keep these lists the same as backend/models/figure.js: the server only
 * accepts these values. Only the choices are stored; the app draws the figure from them.
 */
export const FIGURE_VERSION = 1;

export const FIGURE_OPTIONS = {
  skin: ['s1', 's2', 's3', 's4', 's5', 's6'],
  hair: ['none', 'buzz', 'crew', 'fade', 'quiff', 'sidepart', 'slick', 'curly', 'afro', 'mohawk'],
  hairColour: ['black', 'darkbrown', 'brown', 'blonde', 'ginger', 'grey'],
  beard: ['none', 'stubble', 'short', 'full', 'goatee'],
  brows: ['thin', 'normal', 'thick'],
  boots: ['black', 'white', 'red', 'blue', 'gold', 'neon'],
  pose: ['stand', 'ball', 'celebrate', 'keeper', 'airplane', 'kneeslide', 'siu', 'flex'],
  // Last on purpose: generated avatars pick choices in this order, so adding it changed none of theirs.
  shirt: ['green', 'red', 'blue', 'sky', 'white', 'black', 'yellow', 'orange', 'purple', 'maroon']
} as const;

export type FigureField = keyof typeof FIGURE_OPTIONS;
export const FIGURE_FIELDS = Object.keys(FIGURE_OPTIONS) as FigureField[];
export type Figure = { v: number } & { [K in FigureField]: (typeof FIGURE_OPTIONS)[K][number] };

/** Fields picked from colour swatches; the others are picked by name. */
export const SWATCH_FIELDS: FigureField[] = ['skin', 'hairColour', 'boots', 'shirt'];

export const SKIN: Record<Figure['skin'], string> = { s1: '#f6d7c3', s2: '#e8b896', s3: '#c98e66', s4: '#a86b45', s5: '#7a4a2c', s6: '#4f2f1c' };
export const HAIR: Record<Figure['hairColour'], string> = { black: '#1b1714', darkbrown: '#3b2618', brown: '#6b4428', blonde: '#d8b15a', ginger: '#b5532a', grey: '#9a9a96' };
export const BOOTS: Record<Figure['boots'], string> = { black: '#141414', white: '#f4f4f0', red: '#d2283a', blue: '#2563eb', gold: '#d4ad55', neon: '#b6f23a' };
export const SHIRT: Record<Figure['shirt'], string> = { green: '#1f8a5b', red: '#c4123a', blue: '#1d4ed8', sky: '#38bdf8', white: '#f4f4f0', black: '#1c1c1e', yellow: '#facc15', orange: '#ea580c', purple: '#7c3aed', maroon: '#7f1d1d' };

/** The colour behind a swatch choice. */
export const swatchColour = (field: FigureField, value: string) =>
  field === 'skin' ? SKIN[value as Figure['skin']] : field === 'hairColour' ? HAIR[value as Figure['hairColour']]
    : field === 'boots' ? BOOTS[value as Figure['boots']] : field === 'shirt' ? SHIRT[value as Figure['shirt']] : '';

/** The kit the figure wears: the group's colours on cards, a team's colours on the pitch. */
export interface Kit { shirt: string; shorts: string; socks: string }
export const DEFAULT_KIT: Kit = { shirt: '#1f8a5b', shorts: '#f2ecdc', socks: '#1f8a5b' };

const kits = new Map<string, Kit>();
/**
 * The kit a player picked for their own avatar (cards, the editor). Match line-ups use the team
 * colours instead (see kit.ts). The same object comes back for the same shirt, so pictures are kept.
 */
export const figureKit = (f: Pick<Figure, 'shirt'>): Kit => {
  const shirt = SHIRT[f.shirt] ?? DEFAULT_KIT.shirt;
  let kit = kits.get(shirt);
  if (!kit) { kit = { shirt, shorts: DEFAULT_KIT.shorts, socks: shirt }; kits.set(shirt, kit); }
  return kit;
};

/** Where a new avatar starts in the editor. */
export const DEFAULT_FIGURE: Figure = { v: FIGURE_VERSION, skin: 's3', hair: 'fade', hairColour: 'black', beard: 'none', brows: 'normal', boots: 'black', pose: 'stand', shirt: 'green' };

/** True for a complete set of allowed choices. */
export const isFigure = (f: unknown): f is Figure => !!f && typeof f === 'object'
  && FIGURE_FIELDS.every(k => (FIGURE_OPTIONS[k] as readonly string[]).includes((f as Record<string, string>)[k]));

/**
 * A short name for one drawing (choices + kit + size), used to keep pictures already drawn.
 * The same choices always give the same name; any change gives a new one.
 */
export const figureKey = (f: Figure, kit: Kit = DEFAULT_KIT, size = 0) => {
  const text = [`v${f.v}`, ...FIGURE_FIELDS.map(k => f[k]), kit.shirt, kit.shorts, kit.socks, size].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `fig${RENDER_VERSION}-${h.toString(36)}`;
};

/** Raise when the drawing code changes, so phones draw every avatar again instead of keeping old pictures. */
export const RENDER_VERSION = 4;
