import * as THREE from 'three';
import { CLIP_LENGTH, EMOTE, Rig, animate, applyPose, blendPose, buildFigure, disposeFigure, loadModel, snapshotPose } from './figure-builder';
import { DEFAULT_FIGURE, FIGURE_OPTIONS } from './figure-options';

const same = (a: ReturnType<typeof snapshotPose>, b: ReturnType<typeof snapshotPose>) =>
  a.q.every((q, i) => q.angleTo(b.q[i]) < 1e-4) && a.p.every((p, i) => p.distanceTo(b.p[i]) < 1e-6);

describe('Blending between poses', () => {
  beforeAll(() => loadModel(THREE));

  it('starts at the old pose, ends at the new one, and passes between them', () => {
    const fig = buildFigure(THREE, { ...DEFAULT_FIGURE, pose: 'stand' });
    const rig = fig.userData['rig'] as Rig;
    applyPose(rig, 'stand');
    const from = snapshotPose(rig);
    applyPose(rig, 'flex');
    const to = snapshotPose(rig);
    blendPose(rig, from, to, 0);
    expect(same(snapshotPose(rig), from)).toBeTrue();
    blendPose(rig, from, to, 1);
    expect(same(snapshotPose(rig), to)).toBeTrue();
    blendPose(rig, from, to, 0.5);
    const half = snapshotPose(rig);
    expect(same(half, from) || same(half, to)).toBeFalse();
    disposeFigure(fig);
  });

  it('draws the beard with a clean cut edge, not a see-through fade', () => {
    const fig = buildFigure(THREE, { ...DEFAULT_FIGURE, beard: 'full' });
    const beard = fig.getObjectByName('beard') as THREE.Mesh;
    expect(beard).toBeTruthy();
    const m = beard.material as THREE.Material;
    expect(m.transparent).toBeFalse();
    expect(m.alphaTest).toBe(0);   // the edge is cut into the shape itself, so it is smooth at any size
    disposeFigure(fig);
  });

  it('gives every pose an emote, and every emote ends without anything left at an odd angle', () => {
    for (const pose of FIGURE_OPTIONS.pose) {
      const fig = buildFigure(THREE, { ...DEFAULT_FIGURE, pose });
      const rig = fig.userData['rig'] as Rig;
      const clip = EMOTE[pose];
      for (let t = 0; t <= CLIP_LENGTH[clip]; t += 0.1) {
        animate(rig, clip, t);
        for (const q of snapshotPose(rig).q) expect(Number.isFinite(q.x + q.y + q.z + q.w)).withContext(`${pose} at ${t}`).toBeTrue();
      }
      applyPose(rig);
      const after = snapshotPose(rig);
      applyPose(rig, 'stand');
      applyPose(rig);
      expect(same(after, snapshotPose(rig))).withContext(pose).toBeTrue();
      disposeFigure(fig);
    }
  });
});
