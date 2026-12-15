import { AvatarRender } from './avatar-render.service';
import { DEFAULT_FIGURE, DEFAULT_KIT, Figure } from './figure-options';
import { hasWebGL, pixelsOf } from './testing/pixels';

/** Pictures are drawn in software on test machines, which is slow. */
const SLOW = 60000;

/**
 * A fresh renderer for each test. Sizes differ between tests on purpose: pictures are kept by
 * choices + size, so a picture kept by an earlier test would otherwise come back without drawing.
 */
const fresh = (effects = true) => {
  const r = new AvatarRender();
  if (!effects) r.loadPost = () => Promise.reject(new Error('offline'));
  return r;
};

const alphaAt = (px: ImageData, x: number, y: number) => px.data[(y * px.width + x) * 4 + 3];

/** The mean colour of the pixels the figure covers. */
const meanOpaque = (px: ImageData) => {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    if (px.data[i + 3] < 250) continue;
    r += px.data[i]; g += px.data[i + 1]; b += px.data[i + 2]; n++;
  }
  return [r / n, g / n, b / n];
};

describe('Avatar pictures with effects', () => {
  beforeEach(function () { if (!hasWebGL()) pending('no WebGL here'); });

  it('keeps the picture\'s corners transparent', async () => {
    const render = fresh();
    for (const mode of ['bust', 'full'] as const) {
      const px = await pixelsOf((await render.picture(DEFAULT_FIGURE, DEFAULT_KIT, mode, 92))!);
      const w = px.width - 1, h = px.height - 1;
      // A bust is cut at the shoulders, which fill its bottom corners; its top corners are empty.
      const corners = mode === 'bust' ? [[0, 0], [w, 0]] : [[0, 0], [w, 0], [0, h], [w, h]];
      for (const [x, y] of corners) expect(alphaAt(px, x, y)).withContext(`${mode} corner ${x},${y}`).toBe(0);
      let solid = 0;
      for (let y = 0; y < px.height; y++) if (alphaAt(px, px.width >> 1, y) === 255) solid++;
      expect(solid).withContext(`${mode} centre column`).toBeGreaterThan(0);
    }
  }, SLOW);

  it('still draws when the effects can\'t load', async () => {
    const url = await fresh(false).picture(DEFAULT_FIGURE, DEFAULT_KIT, 'bust', 93);
    expect(url).toMatch(/^data:image\/png/);
  }, SLOW);

  it('matches the plain picture\'s colours', async () => {
    const figure: Figure = { ...DEFAULT_FIGURE, skin: 's4' };
    const withFx = meanOpaque(await pixelsOf((await fresh().picture(figure, DEFAULT_KIT, 'full', 120))!));
    const plain = meanOpaque(await pixelsOf((await fresh(false).picture(figure, DEFAULT_KIT, 'full', 121))!));
    for (let c = 0; c < 3; c++) expect(Math.abs(withFx[c] - plain[c])).withContext(`channel ${c}`).toBeLessThan(8);
  }, SLOW);

  it('draws every picture at twice its size, not only the first', async () => {
    const render = fresh();
    const canvas = () => (render as unknown as { renderer: { domElement: HTMLCanvasElement } }).renderer.domElement;
    const first = await pixelsOf((await render.picture(DEFAULT_FIGURE, DEFAULT_KIT, 'bust', 95))!);
    expect(canvas().width).withContext('first picture').toBe(first.width * 2);
    const second = await pixelsOf((await render.picture({ ...DEFAULT_FIGURE, hair: 'buzz' }, DEFAULT_KIT, 'bust', 95))!);
    expect(canvas().width).withContext('second picture, same size').toBe(second.width * 2);
  }, SLOW);

  it('draws again after the phone takes the 3D memory back', async () => {
    const render = fresh();
    expect(await render.picture(DEFAULT_FIGURE, DEFAULT_KIT, 'bust', 94)).toBeTruthy();
    const canvas = (render as unknown as { renderer: { domElement: HTMLCanvasElement } }).renderer.domElement;
    (canvas.getContext('webgl2') as WebGL2RenderingContext).getExtension('WEBGL_lose_context')!.loseContext();
    await new Promise(r => setTimeout(r, 50));
    expect(await render.picture({ ...DEFAULT_FIGURE, hair: 'afro' }, DEFAULT_KIT, 'bust', 94)).toBeTruthy();
  }, SLOW);
});
