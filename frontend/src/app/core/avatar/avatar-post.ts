import type * as T from 'three';
import { HalfFloatType, Uniform } from 'three';
import {
  BlendFunction, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset,
  ToneMappingEffect, ToneMappingMode
} from 'postprocessing';

/**
 * The finishing touches for avatar pictures: smooth edges (SMAA) and a thin cartoon outline.
 * Used only where an avatar is drawn once and kept as a picture, so the extra work never runs
 * while someone is dragging the live avatar. This file (and the postprocessing library) is loaded
 * together with three.js; if it can't load, pictures are simply drawn without it.
 */

// Darkens a pixel that sits in front of a clearly farther neighbour: the figure's silhouette,
// and where an arm or the head passes in front of the body. The line is the pixel's own colour
// made darker, so it takes the tone of the skin, hair or shirt underneath instead of black.
// Alpha passes through untouched, so the picture's background stays clear.
const INK_EDGE = /* glsl */ `
uniform float strength;
uniform float gap;

float viewZAt(const in vec2 uv) {
  float d = readDepth(uv);
  return d >= 1.0 ? -1.0e4 : getViewZ(d);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float edge = 0.0;
  if (depth < 1.0) {
    float z = getViewZ(depth);
    edge = max(edge, step(gap, z - viewZAt(uv + vec2(texelSize.x, 0.0))));
    edge = max(edge, step(gap, z - viewZAt(uv - vec2(texelSize.x, 0.0))));
    edge = max(edge, step(gap, z - viewZAt(uv + vec2(0.0, texelSize.y))));
    edge = max(edge, step(gap, z - viewZAt(uv - vec2(0.0, texelSize.y))));
  }
  outputColor = vec4(inputColor.rgb * (1.0 - strength * edge), inputColor.a);
}
`;

/** A one-pixel outline in the darker tone of whatever it borders. */
export class InkEdgeEffect extends Effect {
  /** `strength`: how much darker the line is (0–1); `gap`: the depth step, in metres, that counts as an edge. */
  constructor({ strength = 0.4, gap = 0.1 } = {}) {
    super('InkEdgeEffect', INK_EDGE, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([['strength', new Uniform(strength)], ['gap', new Uniform(gap)]])
    });
  }
}

export interface PictureComposer {
  /** Draws the scene through the effects onto the renderer's canvas, at `w` × `h` pixels. */
  render(scene: T.Scene, camera: T.Camera, w: number, h: number): void;
  dispose(): void;
}

/**
 * Made once per renderer and reused for every picture. The renderer's own tone mapping doesn't
 * apply when drawing into the composer's buffers, so it is done here instead, the same way.
 */
export const makePictureComposer = (r: T.WebGLRenderer): PictureComposer => {
  const composer = new EffectComposer(r, { frameBufferType: HalfFloatType });
  const scenePass = new RenderPass();
  const look = new EffectPass(undefined, new InkEdgeEffect(), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
  // Smoothing comes last, on the finished colours, where its edge search sees what people see.
  const smooth = new EffectPass(undefined, new SMAAEffect({ preset: SMAAPreset.HIGH }));
  composer.addPass(scenePass);
  composer.addPass(look);
  composer.addPass(smooth);
  let size = '';
  return {
    render(scene, camera, w, h) {
      scenePass.mainScene = scene;
      scenePass.mainCamera = camera;
      look.mainCamera = camera;
      smooth.mainCamera = camera;
      // The renderer may have been resized for a plain drawing in between, so check the canvas too.
      const canvas = r.domElement;
      if (size !== `${w}x${h}` || canvas.width !== w || canvas.height !== h) { size = `${w}x${h}`; composer.setSize(w, h, false); }
      composer.render();
    },
    dispose() { composer.dispose(); }
  };
};
