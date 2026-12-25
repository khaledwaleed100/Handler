import type * as T from 'three';

/** Made by avatar-blender/build_app_avatars.py. */
const MODEL_URL = 'assets/avatar/player.bin';

type Three = typeof T;
type Vec = [number, number, number];

/** One part of the model as stored in the file. `skin`: it bends with the joints; `mirror`: made for the left side only. */
interface PartInfo { name: string; v: number; t: number; lo: Vec; size: Vec; skin: boolean; mirror: boolean }
export interface ModelInfo {
  /** The joints, in the order the parts' weights count them. */
  bones: string[];
  /** How far (radians) the arms are raised in the model's own shape. */
  bind: number;
  joints: { shoulder: Vec; elbow: number; wrist: number; knuckle: number; tip: number; thumb: Vec; hip: Vec; knee: Vec; head: Vec; eye: Vec; eyeRadius: number; headScale: number };
}
export interface FigureModel extends ModelInfo { geometry: Map<string, T.BufferGeometry> }

let model: FigureModel | null = null;
let loading: Promise<FigureModel> | null = null;

/** Fetches the avatars' shapes once. A failed try can be repeated. */
export const loadModel = (THREE: Three): Promise<FigureModel> =>
  (loading ??= fetch(new URL(MODEL_URL, document.baseURI))
    .then(r => { if (!r.ok) throw new Error(`avatar model: ${r.status}`); return r.arrayBuffer(); })
    .then(data => (model = readModel(THREE, data)))
    .catch(e => { loading = null; throw e; }));

/** The loaded model. `loadModel` must have finished first. */
export const theModel = (): FigureModel => {
  if (!model) throw new Error('The avatar model is not loaded yet');
  return model;
};

/**
 * Reads the file: a header (JSON), then for each part its points, normals, joint weights and triangles.
 * Points and triangle numbers are stored as steps from the one before, low bytes then high bytes,
 * which is what makes the file small once the server compresses it.
 */
const readModel = (THREE: Three, data: ArrayBuffer): FigureModel => {
  const bytes = new Uint8Array(data);
  const headSize = new DataView(data).getUint32(0, true);
  const { parts, ...info } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headSize))) as ModelInfo & { parts: PartInfo[] };
  let at = 4 + headSize;
  const steps = (n: number) => {
    const out = new Uint16Array(n);
    let last = 0;
    for (let i = 0; i < n; i++) { last = (last + bytes[at + i] + (bytes[at + n + i] << 8)) & 0xffff; out[i] = last; }
    at += 2 * n;
    return out;
  };
  /** `per` lists of n bytes, one after the other, woven into n groups. */
  const weave = (n: number, per: number) => {
    const out = new Uint8Array(n * per);
    for (let k = 0; k < per; k++) for (let i = 0; i < n; i++) out[i * per + k] = bytes[at++];
    return out;
  };
  const geometry = new Map<string, T.BufferGeometry>();
  const right = (info.bones.length - 2) / 2;     // a left joint's number + this = the same joint on the right
  for (const part of parts) {
    const position = new Float32Array(part.v * 3);
    for (let a = 0; a < 3; a++) steps(part.v).forEach((q, i) => { position[i * 3 + a] = part.lo[a] + q / 65535 * part.size[a]; });
    const normal = new Int8Array(weave(part.v, 3).buffer);
    const joints = part.skin ? weave(part.v, 4) : null;
    const weights = part.skin ? weave(part.v, 4) : null;
    const index = steps(part.t * 3);
    const make = (p: Float32Array, n: Int8Array, j: Uint8Array | null, i: Uint16Array) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
      if (j && weights) { g.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true)); }
      g.setIndex(new THREE.BufferAttribute(i, 1));
      return g;
    };
    geometry.set(part.name, make(position, normal, joints, index));
    if (!part.mirror) continue;
    // The right side is the left one in a mirror: x turned round, triangles too, and the right joints.
    geometry.set(`${part.name}R`, make(
      position.map((v, i) => (i % 3 ? v : -v)), normal.map((v, i) => (i % 3 ? v : -v)),
      joints && joints.map(b => (b >= 2 ? b + right : b)), index.map((_, i) => index[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1])
    ));
  }
  return { ...info, geometry };
};
