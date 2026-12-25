import type * as T from 'three';
// Loaded only with this file, which is itself loaded only when an avatar is first needed.
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { theModel } from './figure-model';
import { BOOTS, DEFAULT_KIT, Figure, HAIR, Kit, SKIN } from './figure-options';

export { loadModel } from './figure-model';

type Three = typeof T;
type Arm = { shoulder: T.Object3D; elbow: T.Object3D; hand: T.Object3D; fingers: T.Object3D; tips: T.Object3D; thumb: T.Object3D };

/** The movable parts of a figure. Poses and animations only ever turn these. */
export interface Rig {
  /** Everything that moves together (jumps, crouches). Feet at y = 0. */
  body: T.Object3D;
  /** The chest: it grows a little with every breath. */
  torso: T.Object3D;
  head: T.Object3D;
  /** The upper eyelids, hidden inside the head until they close. */
  lids: T.Object3D[];
  arms: Arm[];
  legs: { hip: T.Object3D; knee: T.Object3D }[];
  /** The football, when the pose has one. */
  ball: T.Object3D | null;
  pose: Figure['pose'];
}

/**
 * Builds the 3D footballer from the model made in Blender (see figure-model.ts; `loadModel` first):
 * picks the parts for the player's choices, colours them and hangs them on a skeleton.
 * Units are metres, feet at y = 0, facing the camera (+z).
 *
 * The skeleton's joints all read 0 when a limb hangs straight down, so a pose or an animation is
 * only a few rotations. On an arm or leg joint, `y` turns the limb around its own length. The rig is
 * on `group.userData['rig']`.
 */
export const buildFigure = (THREE: Three, f: Figure, kit: Kit = DEFAULT_KIT): T.Group => {
  const model = theModel();
  const { joints: J } = model;
  // ── Colours. Fabric: a soft sheen in a lighter shade of its own colour, so the kit keeps its true colour.
  const cloth = (color: string) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.8, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).offsetHSL(0, -0.1, 0.18) });
  // Skin a touch richer than its swatch: the lights wash the lightest tones out to grey otherwise.
  const swatch = new THREE.Color(SKIN[f.skin]);
  const pale = smooth(0.25, 0.75, swatch.g);
  const skinTone = swatch.clone().offsetHSL(0, 0.08 + 0.12 * pale, -0.01 - 0.05 * pale);
  const hairTone = new THREE.Color(HAIR[f.hairColour]);
  const skin = new THREE.MeshPhysicalMaterial({ color: skinTone, roughness: 0.55, sheen: 0.25, sheenColor: new THREE.Color('#ff9a7a'), sheenRoughness: 0.6 });
  const hairy = (color: T.Color | string, vertexColors = false) =>
    new THREE.MeshPhysicalMaterial({ color, vertexColors, roughness: 0.6, sheen: 0.4, sheenColor: hairTone.clone().offsetHSL(0, 0, 0.2), sheenRoughness: 0.45, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 });
  const hair = hairy(hairTone);
  const stubble = new THREE.MeshStandardMaterial({ color: hairTone.clone().lerp(skinTone, 0.5), roughness: 0.85, polygonOffset: true, polygonOffsetUnits: -8 });
  const shirt = cloth(kit.shirt), shorts = cloth(kit.shorts), socks = cloth(kit.socks), trim = cloth('#f7f5ef');
  const gold = new THREE.MeshStandardMaterial({ color: '#d4ad55', roughness: 0.4, metalness: 0.3 });
  const boots = new THREE.MeshPhysicalMaterial({ color: BOOTS[f.boots], roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const sole = new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 0.3 });
  const flat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 });

  const group = new THREE.Group();
  group.name = 'figure';

  // ── The skeleton. A "half" joint turns half as far as the joint it goes with: the skin over a
  // bent elbow, knee, hip or shoulder follows it, so the bend stays round instead of pinching.
  const bones = new Map<string, T.Bone>();
  const bone = (name: string, parent: T.Object3D, x = 0, y = 0, z = 0) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    b.rotation.order = 'XZY';
    parent.add(b);
    bones.set(name, b);
    return b;
  };
  const half = (joint: T.Bone, name: string) => {
    const h = bone(name, joint.parent!, ...joint.position.toArray());
    const rest = joint.quaternion.clone();
    const update = h.updateMatrix;
    h.updateMatrix = () => { h.quaternion.slerpQuaternions(rest, joint.quaternion, 0.5); update.call(h); };
  };
  const body = bone('body', group);
  const torso = bone('torso', body, 0, 0.88, 0);
  const arms: Arm[] = [], legs: Rig['legs'] = [];
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'R' : 'L';
    const shoulder = bone(`shoulder${s}`, body, side * J.shoulder[0], J.shoulder[1], J.shoulder[2]);
    shoulder.rotation.z = side * model.bind;
    half(shoulder, `shoulderHalf${s}`);
    const elbow = bone(`elbow${s}`, shoulder, 0, -J.elbow, 0);
    half(elbow, `elbowHalf${s}`);
    const hand = bone(`hand${s}`, elbow, 0, -J.wrist, 0);
    half(hand, `handHalf${s}`);
    const fingers = bone(`fingers${s}`, hand, 0, -J.knuckle, 0);
    const tips = bone(`tips${s}`, fingers, 0, -J.tip, 0);
    const thumb = bone(`thumb${s}`, hand, side * J.thumb[0], J.thumb[1], J.thumb[2]);
    arms.push({ shoulder, elbow, hand, fingers, tips, thumb });
    const hip = bone(`hip${s}`, body, side * J.hip[0], J.hip[1], J.hip[2]);
    half(hip, `hipHalf${s}`);
    const knee = bone(`knee${s}`, hip, side * J.knee[0], J.knee[1], J.knee[2]);
    half(knee, `kneeHalf${s}`);
    legs.push({ hip, knee });
  }
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(model.bones.map(n => bones.get(n)!));

  /** A part that bends with the skeleton, on both sides when it comes in pairs. */
  const wear = (part: string, m: T.Material) => {
    for (const name of [part, `${part}R`]) {
      const geo = model.geometry.get(name);
      if (!geo) continue;
      const o = new THREE.SkinnedMesh(geo, m);
      o.name = name;
      o.frustumCulled = false;       // its own bounds don't know about the pose
      group.add(o);
      o.bind(skeleton, new THREE.Matrix4());
    }
  };
  wear('arm', skin);
  wear('leg', skin);
  wear('shirt', shirt);
  wear('shirt_trim', trim);
  wear('crest', trim);
  wear('crest_in', gold);
  wear('shorts', shorts);
  wear('shorts_stripe', shirt);
  wear('sock', socks);
  wear('sock_band', trim);
  wear('boot', boots);
  wear('sole', sole);
  wear('boot_flash', f.boots === 'gold' ? white : gold);
  wear('laces', sole);
  if (f.pose === 'keeper') {
    wear('glove', new THREE.MeshPhysicalMaterial({ color: '#f5c518', roughness: 0.55, sheen: 0.4 }));
    wear('glove_band', dark);
  }

  // ── The head doesn't bend: its parts simply hang on the neck joint.
  const head = new THREE.Group();
  head.position.set(...J.head);
  body.add(head);
  const onHead = (part: string, m: T.Material, geo = model.geometry.get(part)!) => {
    const o = new THREE.Mesh(geo, m);
    o.name = part;
    o.position.copy(head.position).negate();   // the parts are drawn in place, measured from the floor
    head.add(o);
    return o;
  };
  onHead('head', skin);
  onHead(`brows_${f.brows}`, hair);
  onHead('teeth', flat('#fbfaf6'));
  onHead('mouth', flat('#4a1a1a'));
  onHead('tongue', flat('#d4655e'));
  if (f.hair !== 'none') onHead(`hair_${f.hair}`, f.hair === 'buzz' ? hairy(hairTone.clone().lerp(skinTone, 0.2)) : hair);
  if (f.hair === 'fade' || f.hair === 'quiff' || f.hair === 'mohawk') {
    // Short sides that fade into the skin towards the ears and the neck.
    const from = f.hair === 'quiff' ? 0.6 : 0.2;
    const shape = model.geometry.get('sides')!;
    const p = shape.attributes['position'], colour = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) c.lerpColors(skinTone, hairTone, from + (1 - from) * smooth(1.55, 1.73, p.getY(i))).toArray(colour, i * 3);
    const geo = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(shape.attributes)) geo.setAttribute(name, a);
    geo.setIndex(shape.index);
    geo.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    onHead('sides', hairy('#ffffff', true), geo);
  }
  if (f.beard !== 'none') onHead(`beard_${f.beard}`, f.beard === 'stubble' ? stubble : hair).name = 'beard';

  // ── Eyes: a white ball with an iris and a pupil laid on its front, and a lid that can close over it.
  const lids: T.Object3D[] = [];
  const R = J.eyeRadius;
  const iris = new THREE.MeshStandardMaterial({ color: '#5a3820', roughness: 0.25 });
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * J.eye[0], J.eye[1], J.eye[2]).sub(head.position);
    eye.rotation.y = side * 0.05;
    eye.add(new THREE.Mesh(new THREE.SphereGeometry(R, 32, 24), white));
    // Thin caps on the front of the ball, each a hair above the one under it.
    const front = (lift: number, wide: number, m: T.Material) => {
      const o = new THREE.Mesh(new THREE.SphereGeometry(R * lift, 40, 8, 0, Math.PI * 2, 0, wide), m);
      o.rotation.x = Math.PI / 2;
      eye.add(o);
    };
    front(1.004, 0.55, dark);
    front(1.009, 0.5, iris);
    front(1.014, 0.25, dark);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(R * 0.1, 12, 8), shine);
    glint.position.set(R * 0.17, R * 0.24, R * 0.95);
    glint.scale.z = 0.4;
    eye.add(glint);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(R * 1.045, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    const lash = new THREE.Mesh(new THREE.TorusGeometry(R * 1.04, R * 0.028, 8, 40), dark);
    lash.rotation.x = Math.PI / 2;
    lid.add(lash);
    eye.add(lid);
    lids.push(lid);
    head.add(eye);
  }

  const rig: Rig = { body, torso, head, lids, arms, legs, ball: null, pose: f.pose };
  if (f.pose === 'ball') {
    const football = makeFootball(THREE, 0.115, white, dark);
    football.position.set(...BALL_SPOT);
    group.add(football);
    rig.ball = football;
  }
  group.userData['rig'] = rig;
  applyPose(rig);
  return group;
};

/** Where the ball rests in the ball pose, under the right foot. */
const BALL_SPOT: [number, number, number] = [-0.115, 0.115, 0.36];

/** A football: a white ball with the twelve black five-sided patches curved onto it. */
const makeFootball = (THREE: Three, r: number, white: T.Material, dark: T.Material) => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), white));
  const phi = (1 + Math.sqrt(5)) / 2;
  const corners = [-1, 1].flatMap(a => [-phi, phi].flatMap(b => [[0, a, b], [a, b, 0], [b, 0, a]]));
  for (const [x, y, z] of corners) {
    const patch = new THREE.RingGeometry(0.0001, 1, 40, 3);
    const p = patch.attributes['position'] as T.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i);
      const turn = Math.PI * 2 / 5;
      const a = ((Math.atan2(py, px) % turn) + turn) % turn - turn / 2;
      const k = r * 0.4 * Math.cos(turn / 2) / Math.cos(a);   // a circle's radius cut to five straight sides
      const v = new THREE.Vector3(px * k, py * k, r).setLength(r * 1.004);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    patch.computeVertexNormals();
    const m = new THREE.Mesh(patch, dark);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(x, y, z).normalize());
    g.add(m);
  }
  g.rotation.set(0.35, 0.25, 0.1);
  return g;
};

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** How closed a hand is: 0 flat and open, 1 a fist with the thumb across it. */
const grip = (a: Arm, side: number, k: number) => {
  a.fingers.rotation.set(0, 0, side * (0.18 - 1.55 * k));
  a.tips.rotation.set(0, 0, side * (0.2 - 1.75 * k));
  a.thumb.rotation.set(0.35 * k, side * -0.95 * k, 0);
};

/** Closes the eyes: 0 open, 1 shut. */
const shut = (rig: Rig, k: number) => { for (const lid of rig.lids) lid.rotation.x = -1.1 + 1.65 * k; };

/** Back to standing straight, arms by the sides, hands relaxed. */
export const resetRig = (rig: Rig) => {
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.torso.scale.set(1, 1, 1);
  rig.head.rotation.set(0, 0, 0);
  shut(rig, 0);
  each(rig, (a, side) => {
    a.shoulder.rotation.set(0.04, 0, side * 0.27);
    a.elbow.rotation.set(-0.28, 0, side * -0.1);
    a.hand.rotation.set(0, side * -0.25, 0);
    grip(a, side, 0.22);
  });
  for (const l of rig.legs) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
};

/** Index 0 is the figure's right side (screen left). Side -1 / +1 match. */
const each = (rig: Rig, fn: (a: Arm, side: number) => void) => rig.arms.forEach((a, i) => fn(a, i === 0 ? -1 : 1));

/** Sets the card pose (the still picture, and where animations start from). */
export const applyPose = (rig: Rig, p: Figure['pose'] = rig.pose) => {
  resetRig(rig);
  const [right, left] = rig.legs;
  switch (p) {
    case 'stand': return;
    case 'ball':
      // Right foot resting on top of the ball, left hand on the hip.
      right.hip.rotation.x = -1.2;
      right.knee.rotation.x = 1.2;
      rig.arms[1].shoulder.rotation.set(0.35, 0, 0.85);
      rig.arms[1].elbow.rotation.set(-0.2, 0, -1.55);
      rig.arms[1].hand.rotation.set(0, 0, 0);
      grip(rig.arms[1], 1, 0.85);
      rig.head.rotation.z = 0.05;
      return;
    case 'celebrate':
      // Both arms up in a V, fists closed, chin up, up on one leg.
      each(rig, (a, side) => { a.shoulder.rotation.set(-0.1, 0, side * 2.5); a.elbow.rotation.set(0, 0, side * 0.3); a.hand.rotation.set(0, side * 1.2, 0); grip(a, side, 1); });
      right.hip.rotation.set(-0.75, 0, -0.1);
      right.knee.rotation.x = 1.25;
      rig.body.rotation.z = -0.05;
      rig.head.rotation.x = -0.12;
      return;
    case 'airplane':
      // The aeroplane: arms spread wide, banking into a turn, one leg trailing.
      each(rig, (a, side) => { a.shoulder.rotation.set(0.1, 0, side * 1.6); a.elbow.rotation.set(0, 0, side * 0.06); a.hand.rotation.set(0, 0, 0); grip(a, side, 0); });
      rig.body.rotation.z = 0.22;
      left.hip.rotation.set(0.35, 0, 0.3);
      left.knee.rotation.x = 0.8;
      rig.head.rotation.z = -0.12;
      return;
    case 'kneeslide':
      // The knee slide: on both knees, fists up and wide, chest out, head back.
      right.hip.rotation.set(-0.1, 0, -0.2);
      left.hip.rotation.set(-0.1, 0, 0.2);
      for (const l of rig.legs) l.knee.rotation.x = 2;
      rig.body.position.y = -0.39;
      rig.body.rotation.x = -0.1;
      each(rig, (a, side) => { a.shoulder.rotation.set(-0.15, 0, side * 2.1); a.elbow.rotation.set(0, 0, side * 0.45); a.hand.rotation.set(0, side * 1.2, 0); grip(a, side, 1); });
      rig.head.rotation.x = -0.2;
      return;
    case 'siu':
      // The landing after the jump: feet wide, arms thrown out and down, chest out, chin up.
      right.hip.rotation.set(-0.12, 0, -0.34);
      left.hip.rotation.set(-0.12, 0, 0.34);
      for (const l of rig.legs) l.knee.rotation.x = 0.2;
      rig.body.position.y = -0.05;
      rig.body.rotation.x = -0.05;
      each(rig, (a, side) => { a.shoulder.rotation.set(0.3, 0, side * 0.92); a.elbow.rotation.set(0, 0, side * -0.12); a.hand.rotation.set(0, side * 0.8, 0); grip(a, side, 0); });
      rig.head.rotation.x = -0.16;
      return;
    case 'flex':
      // Double biceps: upper arms out level and turned up, fists curled in by the head, feet planted.
      each(rig, (a, side) => { a.shoulder.rotation.set(0, side * 1.45, side * 1.62); a.elbow.rotation.set(-1.95, 0, 0); a.hand.rotation.set(0, side * -1.2, 0); grip(a, side, 1); });
      right.hip.rotation.z = -0.16;
      left.hip.rotation.z = 0.16;
      rig.head.rotation.set(-0.05, 0, 0.07);
      return;
    case 'keeper':
      keeperStance(rig, 1);
      return;
  }
};

/** Every part a pose moves, in a fixed order, so two snapshots line up part by part. */
const posedParts = (rig: Rig): T.Object3D[] => [
  rig.body, rig.head,
  ...rig.arms.flatMap(a => [a.shoulder, a.elbow, a.hand, a.fingers, a.tips, a.thumb]),
  ...rig.legs.flatMap(l => [l.hip, l.knee])
];

/** Where every posed part is now (turns as quaternions, so poses with different rotation orders mix). */
export interface PoseSnapshot { q: T.Quaternion[]; p: T.Vector3[] }
export const snapshotPose = (rig: Rig): PoseSnapshot => {
  const parts = posedParts(rig);
  return {
    q: parts.map(o => o.quaternion.clone()),
    p: parts.map(o => o.position.clone())
  };
};

/** The figure between two snapshots: k = 0 is `from`, 1 is `to`. */
export const blendPose = (rig: Rig, from: PoseSnapshot, to: PoseSnapshot, k: number) => {
  posedParts(rig).forEach((o, i) => {
    o.quaternion.slerpQuaternions(from.q[i], to.q[i], k);
    o.position.lerpVectors(from.p[i], to.p[i], k);
  });
};

/** Poses whose figure has its own props (the ball, the gloves) are rebuilt rather than blended into. */
export const blendable = (a: Figure['pose'], b: Figure['pose']) => ![a, b].some(p => p === 'ball' || p === 'keeper');

/** The goalkeeper's ready stance: knees bent, weight forward, both gloves up and open. `k` is how far into it. */
const keeperStance = (rig: Rig, k: number) => {
  for (const l of rig.legs) { l.hip.rotation.x = -0.6 * k; l.knee.rotation.x = 0.95 * k; }
  rig.legs[0].hip.rotation.z = -0.24 * k;
  rig.legs[1].hip.rotation.z = 0.24 * k;
  rig.body.position.y = -0.1 * k;
  rig.body.rotation.x = 0.1 * k;
  each(rig, (a, side) => {
    a.shoulder.rotation.set(0.04 - 0.45 * k, side * 1.1 * k, side * (0.24 + 0.55 * k));
    a.elbow.rotation.set(-0.28 - 1.35 * k, 0, side * -0.1 * (1 - k));
    a.hand.rotation.set(0.2 * k, side * (-0.25 + 0.4 * k), 0);
    grip(a, side, 0.22 * (1 - k));
  });
  rig.head.rotation.x = -0.08 * k;
};

// ── Animations ──────────────────────────────────────────────────────────────

export const CLIPS = ['idle', 'wave', 'celebrate', 'kick', 'save'] as const;
export type Clip = (typeof CLIPS)[number];
/** How long each clip lasts in seconds; idle and wave loop. */
export const CLIP_LENGTH: Record<Clip, number> = { idle: 4, wave: 2, celebrate: 1.8, kick: 1.6, save: 1.6 };

/** The emote each pose plays when someone taps the avatar. */
export const EMOTE: Record<Figure['pose'], Clip> = {
  stand: 'wave', ball: 'kick', keeper: 'save', celebrate: 'celebrate', airplane: 'celebrate', kneeslide: 'celebrate', siu: 'celebrate', flex: 'celebrate'
};

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** 0 → 1 over [a, b] seconds, eased. */
const span = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)));

/** Breathing, a slow look around and a blink now and then: what a figure does when nothing happens. */
const breathe = (rig: Rig, t: number) => {
  rig.torso.scale.y = 1 + 0.012 * Math.sin(t * 2.2);
  rig.head.rotation.y += 0.09 * Math.sin(t * 0.7);
  rig.head.rotation.z += 0.025 * Math.sin(t * 0.9 + 1);
  shut(rig, Math.max(0, 1 - Math.abs((t % 3.3) - 0.1) / 0.1));
};

/**
 * Puts the figure at time `t` (seconds) of a clip. The pose comes first, then the movement on top,
 * so every clip starts and ends where the card picture is.
 */
export const animate = (rig: Rig, clip: Clip, t: number) => {
  applyPose(rig);
  const [right, left] = rig.arms;
  switch (clip) {
    case 'idle':
      breathe(rig, t);
      each(rig, (a, side) => { a.shoulder.rotation.z += side * 0.03 * Math.sin(t * 2.2); });
      return;
    case 'wave': {
      applyPose(rig, 'stand');
      breathe(rig, t);
      const up = span(t, 0, 0.3) * (1 - span(t, 1.7, 2));
      right.shoulder.rotation.set(0.04 - 0.14 * up, 0, -0.24 - 2.05 * up);
      right.elbow.rotation.set(-0.28 * (1 - up), 0, 0.1 + (-0.55 + 0.4 * Math.sin(t * 12)) * up);
      right.hand.rotation.y = 0.25 + 1.2 * up;
      grip(right, -1, 0.22 * (1 - up));
      rig.head.rotation.z += 0.06 * up;
      return;
    }
    case 'celebrate': {
      // Jump twice with fists pumping, then land in the V.
      applyPose(rig, 'stand');
      const hop = Math.max(0, Math.sin(Math.min(t, 1.2) * Math.PI / 0.6));
      rig.body.position.y = 0.16 * hop;
      for (const l of rig.legs) l.knee.rotation.x = 0.5 * (1 - hop) * span(t, 0, 0.15) * (1 - span(t, 1.2, 1.5));
      const pump = span(t, 0, 0.25);
      each(rig, (a, side) => {
        a.shoulder.rotation.set(-0.1, 0, side * (0.24 + 2.3 * pump - 0.25 * hop));
        a.elbow.rotation.set(-0.28 * (1 - pump), 0, side * (0.35 + 0.5 * hop) * pump);
        a.hand.rotation.y = side * (-0.25 + 1.45 * pump);
        grip(a, side, 0.22 + 0.78 * pump);
      });
      rig.head.rotation.x = -0.12 * pump;
      shut(rig, 0.35 * hop); // a happy squint at the top of each jump
      return;
    }
    case 'kick': {
      // Wind up, strike, follow through; the ball (if any) flies away and comes back for the next go.
      applyPose(rig, 'stand');
      const back = span(t, 0, 0.45);
      const strike = span(t, 0.45, 0.65);
      const settle = span(t, 1.1, 1.6);
      const leg = rig.legs[0];
      leg.hip.rotation.x = (0.55 * back - 1.5 * strike) * (1 - settle);
      leg.knee.rotation.x = (1.1 * back - 1.0 * strike) * (1 - settle);
      rig.body.rotation.x = (0.05 * back - 0.1 * strike) * (1 - settle);
      left.shoulder.rotation.z = 0.1 + 0.7 * strike * (1 - settle);
      right.shoulder.rotation.x = -0.5 * strike * (1 - settle);
      if (rig.ball) {
        const fly = clamp01((t - 0.62) / 0.6);
        rig.ball.position.set(BALL_SPOT[0], BALL_SPOT[1] + 1.2 * fly - 1.4 * fly * fly, BALL_SPOT[2] + 2.4 * fly);
        rig.ball.rotation.x = fly * 12;
        rig.ball.visible = fly < 0.98 || t > 1.5;
        if (t > 1.5) rig.ball.position.set(...BALL_SPOT);
      }
      return;
    }
    case 'save': {
      // Ready crouch, push off, a full-length dive with both gloves reaching for the ball, land, get up.
      applyPose(rig, 'stand');
      const dive = span(t, 0.32, 0.75) * (1 - span(t, 1.15, 1.55)); // 0 on the ground, 1 fully stretched out
      const ready = span(t, 0, 0.25) * (1 - dive) * (1 - span(t, 1.3, 1.6));
      keeperStance(rig, ready);
      const mix = (from: number, to: number) => from + (to - from) * dive;
      const { x, z } = rig.body.rotation;
      const air = dive * (1 - span(t, 0.95, 1.25));
      // Nearly level, turned a little towards the camera.
      rig.body.rotation.set(mix(x, 0), -0.25 * dive, mix(z, 1.3));
      rig.body.position.set(0.72 * dive, rig.body.position.y * (1 - dive) + 0.04 * dive + 0.5 * air, 0);
      // The arms stay clear of the head on both sides, so the reach is easy to see.
      each(rig, (a, side) => {
        a.shoulder.rotation.set(mix(a.shoulder.rotation.x, -0.25), a.shoulder.rotation.y, mix(a.shoulder.rotation.z, side * 2.35));
        a.shoulder.rotation.y = mix(a.shoulder.rotation.y, 0);
        a.elbow.rotation.set(mix(a.elbow.rotation.x, 0), 0, mix(a.elbow.rotation.z, side * 0.35));
        a.hand.rotation.set(mix(a.hand.rotation.x, 0), mix(a.hand.rotation.y, side * 1.3), 0);
        grip(a, side, 0.22 * (1 - Math.max(ready, dive)));
      });
      // Trailing legs: one nearly straight, one bent, like a real dive.
      const [low, high] = rig.legs;
      low.hip.rotation.set(mix(low.hip.rotation.x, 0.25), 0, mix(low.hip.rotation.z, -0.12));
      low.knee.rotation.x = mix(low.knee.rotation.x, 0.15);
      high.hip.rotation.set(mix(high.hip.rotation.x, -0.45), 0, mix(high.hip.rotation.z, 0.1));
      high.knee.rotation.x = mix(high.knee.rotation.x, 0.95);
      rig.head.rotation.set(mix(rig.head.rotation.x, -0.15), 0, -0.3 * dive);
      return;
    }
  }
};

/** Frees everything the figure made (call when it's no longer drawn). */
export const disposeFigure = (root: T.Object3D) => {
  root.traverse(o => {
    const m = o as T.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const x of mats) x.dispose();
  });
};

/**
 * The scene's lights, a soft shadow under the feet, and the camera that frames a standing figure.
 * `env` is the room light from `roomEnvironment`: it gives the sheen on the kit and the shine on the
 * boots something to reflect. It lights the figure only; the background stays clear. All the lights
 * sit in one group, so a live view can turn them with its camera and keep the face lit.
 */
export const stage = (THREE: Three, aspect: number, env: T.Texture | null = null) => {
  const scene = new THREE.Scene();
  scene.environment = env;
  // The room adds a soft light from every side, so the direct lights are turned down to match:
  // without that, the lightest skins went chalky and the kits turned pastel.
  scene.environmentIntensity = 0.35;
  const lights = new THREE.Group();
  lights.add(new THREE.HemisphereLight('#ffffff', '#41524a', 1.2));
  const key = new THREE.DirectionalLight('#fff4e6', 1.45);
  key.position.set(1.4, 2.6, 3.2);
  lights.add(key);
  const fill = new THREE.DirectionalLight('#e3eeff', 0.5);
  fill.position.set(-2.6, 1.2, 2);
  lights.add(fill);
  const rim = new THREE.DirectionalLight('#d8f3e6', 1.1);
  rim.position.set(-1.2, 2.4, -2.8);
  lights.add(rim);
  scene.add(lights);
  scene.add(contactShadow(THREE));
  const camera = new THREE.PerspectiveCamera(26, aspect, 0.1, 30);
  camera.position.set(0, 1.08, 4.6);
  camera.lookAt(0, 0.98, 0);
  return { scene, camera, lights };
};

/**
 * Points the camera so nothing is cut off: a tall quiff, an afro, or arms spread wide. Figures keep
 * the same size next to each other; the camera only steps back when a pose or a style needs the room.
 */
export const frameFigure = (THREE: Three, camera: T.PerspectiveCamera, figure: T.Object3D, mode: 'bust' | 'full') => {
  figure.updateMatrixWorld(true);
  const rig = figure.userData['rig'] as Rig;
  const box = new THREE.Box3().setFromObject(rig.head, true);
  if (mode === 'full') {
    // The limbs reach a little past their joints: room for the hands, the elbows and the boots.
    const v = new THREE.Vector3();
    const reach = (o: T.Object3D, x: number, y: number, z: number, room: number) => {
      o.localToWorld(v.set(x, y, z));
      box.union(new THREE.Box3().setFromCenterAndSize(v, new THREE.Vector3(room, room, room)));
    };
    for (const a of rig.arms) { reach(a.elbow, 0, 0, 0, 0.1); reach(a.tips, 0, -0.03, 0, 0.07); }
    for (const l of rig.legs) { reach(l.knee, 0, 0, 0, 0.12); reach(l.knee, 0, -0.4, 0.13, 0.08); reach(l.knee, 0, -0.4, -0.06, 0.08); }
    if (rig.ball) reach(rig.ball, 0, 0, 0, 0.23);
  }
  const up = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.96, across = up * camera.aspect;
  const x = mode === 'full' ? (box.min.x + box.max.x) / 2 : 0;
  const y = mode === 'full' ? 0.97 : 1.62;
  const need = Math.max((box.max.y - y) / up, mode === 'full' ? (y - box.min.y) / up : 0, (box.max.x - x) / across, (x - box.min.x) / across);
  const far = Math.max(mode === 'full' ? 4.9 : 1.62, need + box.max.z * 0.6);
  camera.position.set(x, y + 0.04, far);
  camera.lookAt(x, y, 0);
};

/**
 * A soft studio room, blurred for lighting, made once per renderer and shared by every figure it
 * draws. The caller owns it: dispose it with the renderer, or when the phone takes the 3D memory back.
 */
export const roomEnvironment = (THREE: Three, r: T.WebGLRenderer): T.Texture => {
  const pmrem = new THREE.PMREMGenerator(r);
  const room = new RoomEnvironment();
  const texture = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  return texture;
};

/** A soft dark blur on the ground under the figure, so it stands somewhere instead of floating. */
const contactShadow = (THREE: Three) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.7),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, 0.002, 0.05);
  plane.name = 'shadow';
  return plane;
};

/**
 * Renderer settings that keep colours soft and true, shared by pictures and live views.
 * ACES was kept over AgX: side by side on all six skins, AgX greyed the skin and made the team
 * kits pastel, while ACES kept both close to their swatches.
 */
export const TONE_EXPOSURE = 0.85;
export const tuneRenderer = (THREE: Three, r: T.WebGLRenderer) => {
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = TONE_EXPOSURE;
};
