import * as THREE from 'three';
import { Rig, applyPose, blendPose, buildFigure, disposeFigure, snapshotPose } from './figure-builder';
import { DEFAULT_FIGURE } from './figure-options';

const same = (a: ReturnType<typeof snapshotPose>, b: ReturnType<typeof snapshotPose>) =>
  a.q.every((q, i) => q.angleTo(b.q[i]) < 1e-4) && a.p.every((p, i) => p.distanceTo(b.p[i]) < 1e-6);

describe('Blending between poses', () => {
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
    const cut: THREE.Material[] = [];
    fig.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && m.alphaTest > 0) cut.push(m); });
    expect(cut.length).toBe(1);
    expect(cut[0].transparent).toBeFalse();
    disposeFigure(fig);
  });
});
