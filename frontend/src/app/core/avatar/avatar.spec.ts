import { DEFAULT_FIGURE, FIGURE_FIELDS, FIGURE_OPTIONS, Figure, figureKey, isFigure } from './figure-options';
import { figureFromId } from './generated-figure';

describe('Avatar choices', () => {
  it('only offers men\'s hair styles', () => {
    for (const gone of ['long', 'bun', 'ponytail']) expect((FIGURE_OPTIONS.hair as readonly string[]).includes(gone)).toBeFalse();
    for (const style of ['buzz', 'crew', 'fade', 'quiff', 'sidepart', 'slick', 'curly', 'afro', 'mohawk']) expect((FIGURE_OPTIONS.hair as readonly string[]).includes(style)).toBeTrue();
  });

  it('knows a complete set of choices from a broken one', () => {
    expect(isFigure(DEFAULT_FIGURE)).toBeTrue();
    expect(isFigure({ ...DEFAULT_FIGURE, hair: 'long' })).toBeFalse();
    expect(isFigure(null)).toBeFalse();
    expect(isFigure({ v: 1 })).toBeFalse();
  });

  it('gives the same picture name for the same choices, and a new one for any change', () => {
    const kit = { shirt: '#c4123a', shorts: '#f2ecdc', socks: '#c4123a' };
    expect(figureKey(DEFAULT_FIGURE, kit, 96)).toBe(figureKey({ ...DEFAULT_FIGURE }, { ...kit }, 96));
    const names = new Set<string>([
      figureKey(DEFAULT_FIGURE, kit, 96),
      figureKey({ ...DEFAULT_FIGURE, hair: 'quiff' }, kit, 96),
      figureKey({ ...DEFAULT_FIGURE, skin: 's6' }, kit, 96),
      figureKey(DEFAULT_FIGURE, { ...kit, shirt: '#1d4ed8' }, 96),
      figureKey(DEFAULT_FIGURE, kit, 160)
    ]);
    expect(names.size).toBe(5);
  });
});

describe('Generated avatars', () => {
  it('are the same every time for the same player', () => {
    expect(figureFromId('64b1f0c2a9d3')).toEqual(figureFromId('64b1f0c2a9d3'));
  });

  it('are always complete and allowed', () => {
    for (let i = 0; i < 300; i++) {
      const f = figureFromId(`player-${i}`);
      expect(isFigure(f)).withContext(`player-${i}`).toBeTrue();
      expect(['stand', 'arms', 'ball', 'thumbs', 'hips']).toContain(f.pose);
    }
  });

  it('vary between players and use every skin tone and hair style', () => {
    const figures: Figure[] = Array.from({ length: 600 }, (_, i) => figureFromId(`id-${i}`));
    expect(new Set(figures.map(f => JSON.stringify(f))).size).toBeGreaterThan(400);
    for (const field of ['skin', 'hair', 'hairColour', 'boots'] as const) {
      expect(new Set(figures.map(f => f[field])).size).withContext(field).toBe(FIGURE_OPTIONS[field].length);
    }
    expect(FIGURE_FIELDS.length).toBe(Object.keys(FIGURE_OPTIONS).length);
  });

  it('are mostly clean-shaven and sometimes bearded', () => {
    const figures = Array.from({ length: 600 }, (_, i) => figureFromId(`b-${i}`));
    const bearded = figures.filter(f => f.beard !== 'none').length / figures.length;
    expect(bearded).toBeGreaterThan(0.25);
    expect(bearded).toBeLessThan(0.6);
  });
});
