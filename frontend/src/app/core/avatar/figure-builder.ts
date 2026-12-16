import type * as T from 'three';
// Loaded only with this file, which is itself loaded only when an avatar is first needed.
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BOOTS, DEFAULT_KIT, Figure, HAIR, Kit, SKIN } from './figure-options';

type Three = typeof T;
type MeshFn = (geo: T.BufferGeometry, m: T.Material, x?: number, y?: number, z?: number) => T.Mesh;
type BallFn = (r: number, m: T.Material, x?: number, y?: number, z?: number) => T.Mesh;

/** The movable parts of a figure. Poses and animations only ever turn these. */
export interface Rig {
  /** Everything that moves together (jumps, crouches). Feet at y = 0. */
  body: T.Group;
  torso: T.Mesh;
  head: T.Group;
  eyes: T.Group[];
  arms: { shoulder: T.Group; elbow: T.Group; hand: T.Group }[];
  legs: { hip: T.Group; knee: T.Group }[];
  /** The football, when the pose has one. */
  ball: T.Mesh | null;
  /** Gloves replace bare hands in the keeper pose. */
  gloves: T.Material;
  skin: T.Material;
  pose: Figure['pose'];
}

/**
 * Builds the 3D footballer: a smooth, friendly cartoon figure (big head, rounded limbs, a real face),
 * in the spirit of phone avatars. Units are metres, feet at y = 0, facing the camera (+z).
 * No model files are downloaded: every part is made here from the player's choices.
 *
 * The figure is a small rig (shoulder, elbow, hip, knee, head pivots), so a pose or an animation is
 * only a few rotations. The rig is on `group.userData['rig']`.
 */
export const buildFigure = (THREE: Three, f: Figure, kit: Kit = DEFAULT_KIT): T.Group => {
  // Fabric: a soft sheen in a lighter shade of its own colour, so the kit keeps its true colour.
  const cloth = (color: string, extra: Partial<T.MeshPhysicalMaterialParameters> = {}) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.8, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).offsetHSL(0, -0.1, 0.18), ...extra });
  const skin = new THREE.MeshPhysicalMaterial({ color: SKIN[f.skin], roughness: 0.52, sheen: 0.25, sheenColor: new THREE.Color('#ff9a7a'), sheenRoughness: 0.6 });
  const earInside = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(SKIN[f.skin]).offsetHSL(0, 0.04, -0.08), roughness: 0.6 });
  const hair = new THREE.MeshPhysicalMaterial({ color: HAIR[f.hairColour], roughness: 0.62, sheen: 0.5, sheenColor: new THREE.Color(HAIR[f.hairColour]).offsetHSL(0, 0, 0.25), sheenRoughness: 0.4 });
  const shirt = cloth(kit.shirt);
  const shorts = cloth(kit.shorts);
  const socks = cloth(kit.socks);
  const trim = cloth('#f7f5ef');
  const boots = new THREE.MeshPhysicalMaterial({ color: BOOTS[f.boots], roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const sole = new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.25 });
  const iris = new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 0.25 });
  // The mouth layers sit on the same skin surface: polygon offsets, not height, decide which is on top.
  const lips = new THREE.MeshStandardMaterial({ color: '#4a1d1b', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const gloves = new THREE.MeshPhysicalMaterial({ color: '#f5c518', roughness: 0.55, sheen: 0.4 });

  const mesh: MeshFn = (geo, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    return o;
  };
  const pivot = (x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    return g;
  };
  const capsule = (r: number, len: number, m: T.Material, y = -(len / 2 + r)) => mesh(new THREE.CapsuleGeometry(r, len, 8, 20), m, 0, y, 0);
  const ball: BallFn = (r, m, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 32, 24), m, x, y, z);
  const ring = (r: number, tube: number, m: T.Material, y: number) => {
    const o = mesh(new THREE.TorusGeometry(r, tube, 10, 28), m, 0, y, 0);
    o.rotation.x = Math.PI / 2;
    return o;
  };

  const group = new THREE.Group();
  group.name = 'figure';
  const body = new THREE.Group();
  group.add(body);

  // ── Legs: hip → thigh and shorts leg; knee → sock with a white band, boot with a sole.
  const legs: Rig['legs'] = [];
  for (const side of [-1, 1]) {
    const hip = pivot(side * 0.11, 0.62, 0);
    hip.add(ball(0.07, skin));                       // hip joint, same radius as the thigh
    hip.add(capsule(0.07, 0.18, skin, -0.16));
    hip.add(mesh(new THREE.CylinderGeometry(0.098, 0.108, 0.14, 28), shorts, 0, -0.035, 0));
    hip.add(ring(0.104, 0.008, trim, -0.1));
    const knee = pivot(0, -0.3, 0);
    knee.add(ball(0.071, skin));                     // knee joint: no gap when the leg bends
    knee.add(capsule(0.072, 0.13, socks, -0.11));
    knee.add(ring(0.073, 0.01, trim, -0.02));
    const boot = mesh(new THREE.CapsuleGeometry(0.066, 0.13, 8, 18), boots, 0, -0.26, 0.05);
    boot.rotation.x = Math.PI / 2;
    boot.scale.set(1.06, 1, 0.7);
    knee.add(boot);
    const sl = mesh(new THREE.CapsuleGeometry(0.068, 0.14, 6, 16), sole, 0, -0.295, 0.05);
    sl.rotation.x = Math.PI / 2;
    sl.scale.set(1.08, 1, 0.22);
    knee.add(sl);
    hip.add(knee);
    body.add(hip);
    legs.push({ hip, knee });
  }

  // ── Shorts and a sculpted shirt (a turned profile: waist, chest, sloping shoulders).
  const pantsProfile = [[0.2, 0], [0.238, 0.03], [0.246, 0.12], [0.238, 0.18], [0.21, 0.2]].map(([r, y]) => new THREE.Vector2(r, y));
  const pants = mesh(new THREE.LatheGeometry(pantsProfile, 40), shorts, 0, 0.6, 0);
  pants.scale.set(1, 1, 0.8);
  body.add(pants);
  const shirtProfile = [[0.001, -0.02], [0.215, 0], [0.222, 0.08], [0.236, 0.2], [0.255, 0.33], [0.262, 0.42], [0.25, 0.48], [0.2, 0.53], [0.12, 0.56], [0.001, 0.57]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const torso = mesh(new THREE.LatheGeometry(shirtProfile, 48), shirt, 0, 0.74, 0);
  torso.scale.set(1.05, 1, 0.74);
  body.add(torso);
  const collar = mesh(new THREE.TorusGeometry(0.085, 0.02, 12, 28), trim, 0, 1.285, 0.018);
  collar.rotation.x = Math.PI / 2 - 0.3;
  body.add(collar);
  // A small crest on the chest.
  const crest = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 24), trim, 0.1, 1.12, 0.192);
  crest.rotation.x = Math.PI / 2 - 0.12;
  crest.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 20), shirt, 0, 0.002, 0));
  body.add(crest);
  body.add(mesh(new THREE.CylinderGeometry(0.068, 0.076, 0.1, 20), skin, 0, 1.32, 0));

  // ── Arms: shoulder → sleeve with a cuff, upper arm; elbow → forearm and a mitten hand with a thumb.
  const arms: Rig['arms'] = [];
  for (const side of [-1, 1]) {
    const shoulder = pivot(side * 0.27, 1.2, 0);
    shoulder.add(ball(0.086, shirt));
    // The sleeve tapers from the shoulder to the cuff, and the arm continues at the cuff's radius.
    shoulder.add(mesh(new THREE.CylinderGeometry(0.084, 0.07, 0.17, 24), shirt, 0, -0.085, 0));
    shoulder.add(ring(0.07, 0.01, trim, -0.165));
    shoulder.add(capsule(0.058, 0.06, skin, -0.17));
    const elbow = pivot(0, -0.215, 0);
    elbow.add(ball(0.056, skin));                    // elbow joint
    const forearm = mesh(new THREE.CylinderGeometry(0.042, 0.054, 0.21, 24), skin, 0, -0.12, 0); // narrows to the wrist
    elbow.add(forearm);
    elbow.add(ball(0.042, skin, 0, -0.225, 0));       // wrist
    const hand = pivot(0, -0.25, 0);
    // A cartoon mitten: a flattened palm, one rounded block for the curled fingers overlapping it
    // so the outline stays smooth, and the thumb alongside.
    const palm = ball(0.052, skin, 0, -0.035, 0);
    palm.scale.set(1, 1.2, 0.75);
    hand.add(palm);
    const fingers = mesh(new THREE.CapsuleGeometry(0.031, 0.045, 8, 18), skin, 0, -0.078, 0.014);
    fingers.rotation.z = Math.PI / 2;
    fingers.scale.set(1, 1, 0.9);
    fingers.name = 'fingers';
    hand.add(fingers);
    const thumb = mesh(new THREE.CapsuleGeometry(0.024, 0.05, 8, 14), skin, side * -0.045, -0.03, 0.026);
    thumb.rotation.set(-0.25, 0, side * 0.45);
    thumb.name = 'thumb';
    thumb.userData['rest'] = { p: thumb.position.clone(), q: thumb.quaternion.clone() };
    hand.add(thumb);
    elbow.add(hand);
    shoulder.add(elbow);
    body.add(shoulder);
    arms.push({ shoulder, elbow, hand });
  }

  // ── Head: a soft face with a gently tapered jaw, big eyes, lashes, brows, nose, smile, ears.
  const head = pivot(0, 1.64, 0);
  const skullGeo = shapeHead(THREE);
  const skull = mesh(skullGeo, skin);
  skull.scale.set(0.97, 1.04, 0.94);
  head.add(skull);
  // Where the face surface is at (x, y), measured on the skull itself, so every feature sits ON the
  // skin: eyes, brows and nose are placed from this depth, never at a guessed height above it.
  skull.updateMatrix();
  skull.matrixWorld.copy(skull.matrix);
  const ray = new THREE.Raycaster();
  const surfaceZ = (x: number, y: number) => {
    ray.set(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(skull, false)[0];
    return hit ? hit.point.z : 0.27;
  };
  const slopeAt = (x: number, y: number) => Math.atan2(surfaceZ(x, y + 0.01) - surfaceZ(x, y - 0.01), 0.02);
  const eyes: T.Group[] = [];
  for (const side of [-1, 1]) {
    // A cartoon ear: an oval shell leaning back a little, a darker bowl on its outer face and a
    // soft lobe, set into the side of the head so there is no gap.
    const ear = pivot(side * 0.29, -0.012, -0.018);
    ear.rotation.set(0, side * 0.25, side * -0.08);
    const shell = ball(0.06, skin);
    shell.scale.set(0.42, 1, 0.74);
    ear.add(shell);
    const bowl = ball(0.042, earInside, side * 0.017, 0.004, 0.005);
    bowl.scale.set(0.3, 0.8, 0.56);
    ear.add(bowl);
    const lobe = ball(0.026, skin, side * 0.002, -0.046, 0.006);
    lobe.scale.set(0.62, 1, 0.9);
    ear.add(lobe);
    head.add(ear);
    // The eye is a shallow dome set into the face: only its front 1.5 cm stands out of the skin.
    const ex = side * 0.102, ey = 0.02;
    const eye = pivot(ex, ey, surfaceZ(ex, ey) - 0.022);
    eye.rotation.x = -slopeAt(ex, ey) * 0.6;
    const sclera = ball(0.064, white);
    sclera.scale.set(1, 1.15, 0.58);
    eye.add(sclera);
    // Iris, pupil and highlight are thin discs on the front of the eye, a hair proud of it, not marbles.
    const flat = (r: number, m: T.Material, x: number, y: number, front: number) => {
      const o = ball(r, m, x, y, front - r * 0.3);
      o.scale.set(1, 1, 0.3);
      return o;
    };
    eye.add(flat(0.04, iris, side * -0.004, -0.004, 0.0405));
    eye.add(flat(0.021, dark, side * -0.004, -0.004, 0.0435));
    eye.add(flat(0.0105, white, 0.013, 0.014, 0.0455));
    head.add(eye);
    eyes.push(eye);
    const browR = f.brows === 'thin' ? 0.009 : f.brows === 'thick' ? 0.021 : 0.014;
    const bx = side * 0.104, by = 0.115;
    const brow = mesh(new THREE.CapsuleGeometry(browR, 0.07, 4, 10), hair, bx, by, surfaceZ(bx, by) - browR * 0.45);
    brow.rotation.set(slopeAt(bx, by), 0, Math.PI / 2 + side * 0.14);
    head.add(brow);
  }
  const nose = ball(0.034, skin, 0, -0.045, surfaceZ(0, -0.045) - 0.012);
  nose.scale.set(0.95, 0.9, 0.85);
  head.add(nose);
  addHair(THREE, head, f, hair, skullGeo, skull.scale);
  addBeard(THREE, head, f, hair, skullGeo, skull.scale, SKIN[f.skin]);
  addMouth(THREE, head, skull, lips, white, SKIN[f.skin]);
  body.add(head);

  const rig: Rig = { body, torso, head, eyes, arms, legs, ball: null, gloves, skin, pose: f.pose };
  if (f.pose === 'ball') {
    const football = ball(0.12, white, -0.11, 0.12, 0.33);
    football.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.121, 1), 1), new THREE.LineBasicMaterial({ color: '#2a2a2a' })));
    group.add(football);
    rig.ball = football;
  }
  if (f.pose === 'keeper') for (const a of arms) a.hand.traverse(o => { if ((o as T.Mesh).isMesh) (o as T.Mesh).material = gloves; });
  group.userData['rig'] = rig;
  applyPose(rig);
  return group;
};

/** Where hair grows and how thick it is at a point of the head, for each style (head coordinates, radius 0.3). */
const hairAt = (style: Figure['hair'], x: number, y: number, z: number): { a: number; d: number; dy: number; dz: number } => {
  const facing = z / 0.3;
  const side = Math.abs(x) / 0.3;
  const gauss = (v: number, w: number) => Math.exp(-((v / w) ** 2));
  // Where the hairline runs: across the forehead in front, above the ears at the sides, down to the nape at the back.
  const front = smooth(0.1, 0.5, facing);
  const line = (forehead: number, ear = 0.03, nape = -0.14) => {
    const sideLine = ear + (nape - ear) * smooth(-0.15, -0.75, facing);
    return sideLine + (forehead + 0.04 * side * side - sideLine) * front;
  };
  const cover = (hl: number) => smooth(hl - 0.022, hl + 0.012, y);
  // A fine grain that follows the way hair lies (front to back), so light catches in strands.
  const grain = (amount: number, freq = 95) => amount * Math.sin(x * freq + z * 8);
  let a = 0, d = 0, dy = 0, dz = 0;
  switch (style) {
    case 'none': break;
    case 'buzz':
      a = cover(line(0.16)); d = 0.011 + grain(0.0015);
      break;
    case 'crew':
      a = cover(line(0.165)); d = 0.014 + 0.014 * smooth(0.09, 0.24, y) + grain(0.002);
      break;
    case 'fade': {
      // Skin on the sides, growing out to a thick top.
      a = cover(line(0.17, 0.0, -0.12)); d = 0.003 + 0.05 * smooth(0.02, 0.2, y) + grain(0.002);
      break;
    }
    case 'quiff': {
      a = cover(line(0.17));
      const lift = gauss(facing - 0.62, 0.38) * gauss(y - 0.2, 0.13);          // the swept-up front
      d = 0.032 * (1 - 0.5 * smooth(0.12, 0.27, side) * (1 - smooth(0.0, 0.2, y)) ) + 0.07 * lift + grain(0.003);
      dy = 0.06 * lift; dz = 0.045 * lift;
      break;
    }
    case 'sidepart': {
      a = cover(line(0.165));
      const partX = 0.08 - 0.09 * Math.max(0, -facing);                        // the parting, curving back
      const groove = gauss(x - partX, 0.011) * smooth(-0.3, 0.2, facing) * smooth(0.12, 0.2, y);
      const more = smooth(0.0, -0.18, x) * smooth(0.08, 0.2, y);               // more hair swept over one side
      d = 0.032 + 0.02 * more - 0.016 * groove + grain(0.003, 70);
      break;
    }
    case 'slick': {
      a = cover(line(0.19, 0.03, -0.15));
      d = 0.03 + 0.016 * smooth(-0.1, -0.6, facing) + 0.008 * smooth(0.1, 0.3, y) + grain(0.006, 120);
      break;
    }
    case 'curly': {
      a = cover(line(0.17));
      const c1 = Math.sin(x * 78 + z * 44) * Math.sin(y * 82 + z * 61);
      const c2 = Math.sin(x * 51 - y * 66 + 1.3) * Math.sin(z * 73 + y * 40);
      const clump = Math.max(0, 0.55 * c1 + 0.45 * c2);
      d = 0.034 + 0.042 * clump;
      break;
    }
    case 'afro': {
      a = cover(line(0.19, -0.02, -0.12));
      const round = 0.075 * smooth(-0.06, 0.14, y) + 0.04 * smooth(0.08, 0.25, y);
      d = round + 0.005 * Math.sin(x * 60) * Math.sin(y * 60 + z * 30);
      break;
    }
    case 'mohawk': {
      const ridge = (1 - smooth(0.035, 0.058, Math.abs(x))) * cover(line(0.17, 0.03, -0.15) + 0.0);
      const sides = cover(line(0.16)) * 0.85;
      a = Math.max(ridge, sides);
      d = 0.006 + (0.075 + 0.012 * Math.sin(z * 75)) * ridge;
      dy = 0.04 * ridge;
      break;
    }
  }
  return { a, d, dy, dz };
};

/**
 * Hair that is shaped from the head itself: a copy of the head's surface pushed outwards by the
 * style's thickness, with a real hairline (the copy sinks just under the skin where hair ends), so
 * it hugs the skull, shows a parting, a quiff or a fade, and takes light in fine strands.
 */
const addHair = (THREE: Three, head: T.Group, f: Figure, m: T.Material, skullGeo: T.BufferGeometry, scale: T.Vector3) => {
  if (f.hair === 'none') return;
  const p = skullGeo.attributes['position'] as T.BufferAttribute;
  const n = skullGeo.attributes['normal'] as T.BufferAttribute;
  const index = skullGeo.index as T.BufferAttribute;
  const pos = new Float32Array(p.count * 3);
  const nrm = new Float32Array(p.count * 3);
  const cover = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const { a, d, dy, dz } = hairAt(f.hair, p.getX(i), p.getY(i), p.getZ(i));
    cover[i] = a;
    const push = d * a - 0.0016 * (1 - a);                 // thin edges sink under the skin: a clean hairline
    pos[i * 3] = p.getX(i) + n.getX(i) * push;
    pos[i * 3 + 1] = p.getY(i) + n.getY(i) * push + dy * a;
    pos[i * 3 + 2] = p.getZ(i) + n.getZ(i) * push + dz * a;
    nrm[i * 3] = n.getX(i); nrm[i * 3 + 1] = n.getY(i); nrm[i * 3 + 2] = n.getZ(i);
  }
  const keep: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const [i0, i1, i2] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (cover[i0] > 0.03 || cover[i1] > 0.03 || cover[i2] > 0.03) keep.push(i0, i1, i2);
  }
  if (!keep.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setIndex(keep);
  geo.computeVertexNormals();
  const hair = new THREE.Mesh(geo, m);
  hair.scale.copy(scale);
  head.add(hair);
};

/**
 * The head: a sphere given a face shape. The lower half narrows into a jawline, the chin comes a
 * little forward and down, and the cheeks fill out slightly, so the face has a jaw instead of
 * being a ball. Coordinates are before the skull's scale (radius 0.3).
 */
const shapeHead = (THREE: Three) => {
  const geo = new THREE.SphereGeometry(0.3, 110, 80);
  const pos = geo.attributes['position'] as T.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const low = Math.max(0, -y / 0.3);                  // 0 at the middle of the face, 1 at the bottom
    const front = Math.max(0, z / 0.3);                 // 1 at the very front
    // The jaw keeps the face's width down to the jaw corner, then narrows to the chin, so the
    // head reads as a face with a jaw rather than a ball.
    x *= 1 - 0.27 * smooth(0.3, 0.95, low);
    x *= 1 + 0.03 * Math.exp(-(((y + 0.02) / 0.05) ** 2)) * (1 - 0.5 * front); // cheekbones
    z += 0.038 * low ** 2 * front ** 2;                 // a firmer chin, forward
    y -= 0.03 * smooth(0.4, 1, low) * front ** 2;       // and a little longer
    z *= 1 - 0.1 * smooth(0.25, 0.8, low) * (1 - front); // flatter under the jaw at the sides
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
};

/**
 * An open smile with a row of top teeth, laid onto the face so it follows its curve (not a ring
 * stuck on top). A soft lower lip in a slightly darker skin tone gives it depth.
 */
const addMouth = (THREE: Three, head: T.Group, skull: T.Mesh, inside: T.Material, teethMat: T.Material, skinColour: string) => {
  const w = 0.068, cy = -0.106;
  const top = (x: number) => cy - 0.004 + 0.016 * (x / w) ** 2;
  const bottom = (x: number) => cy - 0.034 * (1 - (x / w) ** 2) - 0.004 + 0.016 * (x / w) ** 2;
  // Teeth stay inside the opening: narrower than the mouth, below the upper lip, above the lower one.
  const teethTop = (x: number) => top(x) - 0.003;
  const teethBottom = (x: number) => Math.max(teethTop(x) - 0.011, bottom(x) + 0.004);
  const N = 24;
  const xs = Array.from({ length: N + 1 }, (_, i) => -w + (2 * w * i) / N);
  const shape = (upper: (x: number) => number, lower: (x: number) => number, narrow = 1) => {
    const sh = new THREE.Shape();
    const row = xs.map(x => x * narrow);
    sh.moveTo(row[0], upper(row[0]));
    for (const x of row) sh.lineTo(x, upper(x));
    for (const x of [...row].reverse()) sh.lineTo(x, lower(x));
    return new THREE.ShapeGeometry(sh);
  };
  // Lay each flat shape onto the face: every point takes the depth of the face right behind it.
  // The head isn't in a scene yet: measure in head coordinates, using only the skull's own scale.
  skull.updateMatrix();
  skull.matrixWorld.copy(skull.matrix);
  const ray = new THREE.Raycaster();
  const onFace = (geo: T.BufferGeometry, lift: number) => {
    const p = geo.attributes['position'] as T.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      ray.set(new THREE.Vector3(p.getX(i), p.getY(i), 1), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObject(skull, false)[0];
      p.setZ(i, (hit ? hit.point.z : 0.27) + lift);
    }
    geo.computeVertexNormals();
    return geo;
  };
  head.add(new THREE.Mesh(onFace(shape(top, bottom), 0.0008), inside));
  const teethPoly = new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const teeth = new THREE.Mesh(onFace(shape(teethTop, teethBottom, 0.9), 0.0008), teethPoly);
  head.add(teeth);
  // Lower lip: a soft rounded line under the opening.
  const lipPts = xs.slice(3, -3).map(x => new THREE.Vector3(x, bottom(x) - 0.006, 0));
  const lipGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lipPts), 24, 0.0075, 8, false);
  const lipPos = lipGeo.attributes['position'] as T.BufferAttribute;
  for (let i = 0; i < lipPos.count; i++) {
    ray.set(new THREE.Vector3(lipPos.getX(i), lipPos.getY(i), 1), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(skull, false)[0];
    lipPos.setZ(i, (hit ? hit.point.z : 0.27) + lipPos.getZ(i) * 0.6 - 0.002);
  }
  lipGeo.computeVertexNormals();
  head.add(new THREE.Mesh(lipGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(skinColour).offsetHSL(0.0, 0.05, -0.08), roughness: 0.5 })));
};

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The beard grows out of the face itself: a copy of the head's surface, pushed outwards where hair
 * grows, so it follows the jaw and chin exactly. How much hair each point has (0 to 1) changes
 * smoothly, and the material cuts it at one half (alphaTest), so the edge is a clean, crisp line at
 * any size instead of a blurry fade. The hair thins to nothing at that line, so the beard meets the
 * skin without a step. Stubble is the same shape, almost flat, in a colour between hair and skin.
 */
const addBeard = (THREE: Three, head: T.Group, f: Figure, hairMat: T.MeshPhysicalMaterial, skullGeo: T.BufferGeometry, scale: T.Vector3, skinColour: string) => {
  if (f.beard === 'none') return;
  // Head coordinates before scaling: the mouth is around y -0.105, x ±0.07.
  const amount = (x: number, y: number, z: number) => {
    const front = Math.max(0, z / 0.3);
    // The back edge: just in front of the ears, then further back below them, along the jaw.
    const back = 0.012 - 0.08 * smooth(-0.06, -0.13, y);
    const facing = smooth(back, back + 0.025, z);
    const mouthHole = 1 - smooth(0.95, 1.6, (x / 0.085) ** 2 + ((y + 0.106) / 0.034) ** 2);
    // The moustache follows the upper lip: a band that droops a little towards the mouth corners.
    const lip = -0.07 - 0.02 * (x / 0.085) ** 2;
    const moustache = smooth(0.15, 0.2, z) * (1 - smooth(0.078, 0.095, Math.abs(x))) * (1 - smooth(0.013, 0.02, Math.abs(y - lip)));
    let a: number;
    if (f.beard === 'goatee') {
      // A rounded chin beard below the lower lip.
      a = smooth(0.14, 0.19, z) * (1 - smooth(0.85, 1.1, (x / 0.062) ** 2 + ((y + 0.165) / 0.05) ** 2));
    } else {
      // The cheek line: from the sideburns by the ears, curving down to the corners of the mouth,
      // so the cheeks stay clear. A full beard sits a little higher than a short one.
      const top = f.beard === 'full' ? 0.0 : -0.025;
      const low = f.beard === 'full' ? -0.07 : -0.082;
      const edge = low + (top - low) * smooth(0.09, 0.27, Math.abs(x));
      a = 1 - smooth(edge - 0.008, edge + 0.008, y);
      // The sideburn, in front of the ear: up to the middle of the ear on a bald head, and with hair
      // all the way up to where the hair starts (tucked a little under it), so beard and hair are one.
      const below = (1 - smooth(0.08, 0.17, z)) * (1 - smooth(-0.013, 0.003, y));
      // Above that, a narrow strip along the front of the ear, as high as the hair comes down.
      const strip = (1 - smooth(0.11, 0.15, z)) * smooth(0.2, 0.5, hairAt(f.hair, x, y + 0.18, z).a);
      const sideburn = Math.max(below, strip);
      a = facing * Math.max(a, sideburn);
    }
    return Math.max(a * (1 - mouthHole), moustache * (1 - mouthHole * 0.7));
  };
  const thick = f.beard === 'stubble' ? 0.0012 : f.beard === 'short' ? 0.012 : f.beard === 'goatee' ? 0.016 : 0.022;
  const src = skullGeo.toNonIndexed();
  const p = src.attributes['position'] as T.BufferAttribute;
  const n = src.attributes['normal'] as T.BufferAttribute;
  // The head's triangles are about a centimetre wide, too coarse for a clean edge round the mouth:
  // the triangles near the beard are split into 16 smaller ones before the edge is cut.
  type V = [number, number, number, number, number, number];
  const mid = (a: V, b: V): V => a.map((v, i) => (v + b[i]) / 2) as V;
  let tris: V[][] = [];
  for (let t = 0; t < p.count; t += 3) {
    const tri = [0, 1, 2].map(k => [p.getX(t + k), p.getY(t + k), p.getZ(t + k), n.getX(t + k), n.getY(t + k), n.getZ(t + k)] as V);
    // Test the corners, the edge midpoints and the centre: the edge band is narrower than a triangle.
    const probes = [...tri, mid(tri[0], tri[1]), mid(tri[1], tri[2]), mid(tri[2], tri[0]), mid(mid(tri[0], tri[1]), tri[2])];
    if (probes.some(v => amount(v[0], v[1], v[2]) > 0.02)) tris.push(tri);
  }
  src.dispose();
  for (let level = 0; level < 2; level++) {
    tris = tris.flatMap(([a, b, c]) => {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    });
  }
  const pts: number[] = [];
  const nrm: number[] = [];
  const rgba: number[] = [];
  for (const tri of tris) {
    const a3 = tri.map(v => amount(v[0], v[1], v[2]));
    if (a3.every(v => v < 0.5)) continue;
    tri.forEach((v, k) => {
      const a = a3[k];
      const long = f.beard === 'full' ? 0.026 * smooth(-0.12, -0.3, v[1]) : 0;
      // Up the sideburn the beard thins to the hair's own thickness, so it slips under the hair.
      const thin = 1 - 0.65 * smooth(-0.05, 0.0, v[1]);
      // Full thickness inside, thinning to nothing at the cut line (a = 0.5).
      const d = (thick + long) * thin * smooth(0.5, 0.85, a);
      const len = Math.hypot(v[3], v[4], v[5]) || 1;
      const [nx, ny, nz] = [v[3] / len, v[4] / len, v[5] / len];
      pts.push(v[0] + nx * d, v[1] + ny * d, v[2] + nz * d);
      nrm.push(nx, ny, nz);
      rgba.push(1, 1, 1, a);
    });
  }
  if (!pts.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  const m = hairMat.clone();
  m.vertexColors = true;
  m.alphaTest = 0.5;
  // Where the beard lies flat on the skin, it must still win over it.
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -1;
  if (f.beard === 'stubble') m.color.lerp(new THREE.Color(skinColour), 0.55);
  const beard = new THREE.Mesh(geo, m);
  beard.scale.copy(scale);
  head.add(beard);
};

/** Back to standing straight, arms by the sides. */
export const resetRig = (rig: Rig) => {
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.torso.scale.set(1.05, 1, 0.74);
  rig.head.rotation.set(0, 0, 0);
  for (const e of rig.eyes) e.scale.set(1, 1, 1);
  for (const [i, a] of rig.arms.entries()) {
    a.shoulder.rotation.set(0, 0, (i === 0 ? -1 : 1) * 0.1);
    a.elbow.rotation.order = 'XYZ';
    a.elbow.rotation.set(0, 0, 0);
    a.hand.rotation.set(0, 0, 0);
    const thumb = a.hand.getObjectByName('thumb');
    const rest = thumb?.userData['rest'] as { p: T.Vector3; q: T.Quaternion } | undefined;
    if (thumb && rest) { thumb.position.copy(rest.p); thumb.quaternion.copy(rest.q); }
  }
  for (const l of rig.legs) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
};

/** Index 0 is the figure's right side (screen left). Side -1 / +1 match. */
const each = (rig: Rig, fn: (a: Rig['arms'][number], side: number) => void) => rig.arms.forEach((a, i) => fn(a, i === 0 ? -1 : 1));

/** Sets the card pose (the still picture, and where animations start from). */
export const applyPose = (rig: Rig, p: Figure['pose'] = rig.pose) => {
  resetRig(rig);
  switch (p) {
    case 'stand': return;
    case 'ball':
      // Right foot resting on top of the ball, hands relaxed.
      rig.legs[0].hip.rotation.x = -1.05;
      rig.legs[0].knee.rotation.x = 0.95;
      return;
    case 'celebrate':
      // Both arms up in a V, fists closed, chin up.
      each(rig, (a, side) => { a.shoulder.rotation.set(-0.1, 0, side * 2.55); a.elbow.rotation.set(0, 0, side * 0.35); });
      rig.head.rotation.x = -0.12;
      return;
    case 'airplane':
      // The aeroplane: arms spread wide, banking into a turn, one leg trailing.
      each(rig, (a, side) => { a.shoulder.rotation.set(0.15, 0, side * 1.52); a.elbow.rotation.set(0, 0, side * 0.08); });
      rig.body.rotation.z = 0.2;
      rig.legs[1].hip.rotation.x = 0.45;
      rig.legs[1].knee.rotation.x = 0.55;
      rig.head.rotation.z = 0.12;
      return;
    case 'kneeslide':
      // The knee slide: on both knees, arms up and wide, head back.
      for (const l of rig.legs) { l.hip.rotation.x = 0.05; l.knee.rotation.x = 1.5; }
      rig.body.position.y = -0.31;
      rig.body.rotation.x = -0.12;
      each(rig, (a, side) => { a.shoulder.rotation.set(-0.25, 0, side * 2.25); a.elbow.rotation.set(0, 0, side * 0.3); });
      rig.head.rotation.x = -0.28;
      return;
    case 'siu':
      // The landing after the jump: feet apart, arms out and down, chest out, chin up.
      rig.legs[0].hip.rotation.z = -0.22;
      rig.legs[1].hip.rotation.z = 0.22;
      for (const l of rig.legs) l.knee.rotation.x = 0.18;
      rig.body.position.y = -0.03;
      rig.body.rotation.x = -0.08;
      each(rig, (a, side) => { a.shoulder.rotation.set(0.35, 0, side * 0.85); a.elbow.rotation.set(0, 0, side * 0.12); });
      rig.head.rotation.x = -0.2;
      return;
    case 'flex':
      // Double biceps: upper arms out level, forearms up, fists closed.
      each(rig, (a, side) => { a.shoulder.rotation.set(0, 0, side * 1.5); a.elbow.rotation.set(0, 0, side * 1.55); });
      rig.head.rotation.x = -0.06;
      return;
    case 'keeper':
      keeperStance(rig, 1);
      return;
  }
};

/** Every part a pose moves, in a fixed order, so two snapshots line up part by part. */
const posedParts = (rig: Rig): T.Object3D[] => [
  rig.body, rig.head,
  ...rig.arms.flatMap(a => [a.shoulder, a.elbow, a.hand, a.hand.getObjectByName('thumb')!]),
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

const keeperStance = (rig: Rig, k: number) => {
  for (const l of rig.legs) { l.hip.rotation.x = -0.55 * k; l.knee.rotation.x = 0.95 * k; }
  rig.legs[0].hip.rotation.z = -0.12 * k;
  rig.legs[1].hip.rotation.z = 0.12 * k;
  rig.body.position.y = -0.075 * k;
  rig.body.rotation.x = 0.12 * k;
  each(rig, (a, side) => { a.shoulder.rotation.set(-1.05 * k, 0, side * (0.1 + 0.08 * k)); a.elbow.rotation.set(-0.55 * k, 0, side * -0.25 * k); });
  rig.head.rotation.x = -0.1 * k;
};

// ── Animations ──────────────────────────────────────────────────────────────

export const CLIPS = ['idle', 'wave', 'celebrate', 'kick', 'save'] as const;
export type Clip = (typeof CLIPS)[number];
/** How long each clip lasts in seconds; idle and wave loop. */
export const CLIP_LENGTH: Record<Clip, number> = { idle: 4, wave: 2, celebrate: 1.8, kick: 1.6, save: 1.6 };

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** 0 → 1 over [a, b] seconds, eased. */
const span = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)));

/** Breathing, a slow look around and a blink now and then: what a figure does when nothing happens. */
const breathe = (rig: Rig, t: number) => {
  rig.torso.scale.y = 1 + 0.012 * Math.sin(t * 2.2);
  rig.head.rotation.y += 0.09 * Math.sin(t * 0.7);
  rig.head.rotation.z += 0.025 * Math.sin(t * 0.9 + 1);
  const blink = (t % 3.3) < 0.12 ? 0.12 : 1;
  for (const e of rig.eyes) e.scale.y = blink;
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
      right.shoulder.rotation.set(-0.1 * up, 0, -0.1 - 2.3 * up);
      right.elbow.rotation.set(0, 0, (0.35 + 0.45 * Math.sin(t * 12)) * up);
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
        a.shoulder.rotation.set(-0.1, 0, side * (0.1 + 2.45 * pump - 0.25 * hop));
        a.elbow.rotation.set(0, 0, side * (0.35 + 0.5 * hop));
      });
      rig.head.rotation.x = -0.12 * pump;
      for (const e of rig.eyes) e.scale.y = 0.55 + 0.45 * (1 - hop); // a happy squint at the top of each jump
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
        rig.ball.position.set(-0.11, 0.12 + 1.2 * fly - 1.4 * fly * fly, 0.33 + 2.4 * fly);
        rig.ball.rotation.x = fly * 12;
        rig.ball.visible = fly < 0.98 || t > 1.5;
        if (t > 1.5) rig.ball.position.set(-0.11, 0.12, 0.33);
      }
      return;
    }
    case 'save': {
      // Ready crouch, push off, a full-length dive with both arms stretched past the head, land, get up.
      applyPose(rig, 'stand');
      const ready = span(t, 0, 0.3) * (1 - span(t, 0.3, 0.4));
      keeperStance(rig, ready);
      const launch = span(t, 0.3, 0.75);                    // 0 → 1: crouch to fully stretched out
      const land = span(t, 1.15, 1.55);                     // 1 → 0: back up
      const dive = launch * (1 - land);
      const air = Math.sin(Math.min(1, launch) * Math.PI * 0.5) * (1 - span(t, 0.95, 1.25));
      rig.body.rotation.set(0, 0, 0);
      rig.body.rotation.z = 1.32 * dive;                    // nearly horizontal
      rig.body.rotation.y = -0.25 * dive;                   // a little turned towards the camera
      rig.body.position.set(0.62 * dive, 0.62 * air * dive + 0.0, 0);
      each(rig, (a, side) => {
        a.shoulder.rotation.set(0, 0, side * (0.1 + (Math.PI + 0.12 - 0.1) * dive));
        a.elbow.rotation.set(0, 0, 0);
      });
      // Trailing legs: one straight, one bent, like a real dive.
      rig.legs[0].hip.rotation.set(0.25 * dive, 0, -0.12 * dive);
      rig.legs[0].knee.rotation.x = 0.15 * dive;
      rig.legs[1].hip.rotation.set(-0.45 * dive, 0, 0.1 * dive);
      rig.legs[1].knee.rotation.x = 0.95 * dive;
      rig.head.rotation.z = -0.25 * dive;
      rig.head.rotation.x = -0.15 * dive;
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
