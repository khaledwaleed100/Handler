import { TestBed } from '@angular/core/testing';
import * as THREE from 'three';
import { AvatarRender } from './avatar-render.service';
import { roomEnvironment, stage } from './figure-builder';
import { DEFAULT_FIGURE, DEFAULT_KIT, FIGURE_OPTIONS, SKIN } from './figure-options';
import { hasWebGL, hexRgb, hueGap, hueSat, luminance, patch, pixelsOf } from './testing/pixels';

/** Pictures are drawn in software on test machines, which is slow. */
const SLOW = 60000;

describe('Avatar lighting', () => {
  beforeEach(function () { if (!hasWebGL()) pending('no WebGL here'); });

  it('uses the room as light but keeps the background clear', () => {
    const r = new THREE.WebGLRenderer();
    const env = roomEnvironment(THREE, r);
    const { scene } = stage(THREE, 1, env);
    expect(scene.environment).toBe(env);
    expect(scene.background).toBeNull();
    // PMREM gives a cube-UV texture made for lighting, not a flat picture.
    expect(env.isTexture).toBeTrue();
    expect(env.mapping).not.toBe(THREE.UVMapping);
    env.dispose();
    r.dispose();
  });

  it('keeps the six skin tones in order and true to their swatch', async () => {
    const render = TestBed.inject(AvatarRender);
    let last = Infinity;
    for (const skin of FIGURE_OPTIONS.skin) {
      const url = await render.picture({ ...DEFAULT_FIGURE, skin }, DEFAULT_KIT, 'bust', 96);
      expect(url).withContext(skin).toBeTruthy();
      const px = await pixelsOf(url!);
      // Both cheeks, under the eyes: one is towards the key light, the other in its shade.
      const a = patch(px, 0.28, 0.5), b = patch(px, 0.72, 0.5);
      const cheek = { r: (a.r + b.r) / 2, g: (a.g + b.g) / 2, b: (a.b + b.b) / 2 };
      const lum = luminance(cheek);
      expect(lum).withContext(`${skin} darker than the one before`).toBeLessThan(last);
      last = lum;
      expect(hueGap(hueSat(cheek).hue, hueSat(hexRgb(SKIN[skin])).hue)).withContext(`${skin} hue`).toBeLessThan(12);
    }
  }, SLOW);

  it('keeps kit colours strong', async () => {
    const render = TestBed.inject(AvatarRender);
    const shirt = '#c4123a';
    const url = await render.picture(DEFAULT_FIGURE, { shirt, shorts: '#f2ecdc', socks: shirt }, 'full', 96);
    const px = await pixelsOf(url!);
    const seen = hueSat(patch(px, 0.4, 0.36)).sat;
    expect(seen).toBeGreaterThanOrEqual(0.6 * hueSat(hexRgb(shirt)).sat);
  }, SLOW);
});
