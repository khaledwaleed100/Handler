import { Injectable } from '@angular/core';
import type * as T from 'three';
import { cachedPicture, savePicture } from './avatar-cache';
import { DEFAULT_KIT, Figure, Kit, figureKey } from './figure-options';

export type PictureMode = 'bust' | 'full';

/**
 * Turns an avatar's choices into a picture, once, and remembers it.
 *
 * One hidden 3D renderer serves the whole app, drawing one avatar at a time; every card, list and
 * line-up then just shows the picture, as cheap as a photo, and share pictures can include it.
 * three.js is loaded only when the first picture is needed (its own file, never in the first load).
 * If 3D isn't available (old phone, blocked), `picture` gives null and screens keep the photo.
 */
/** The canvas scaled down to `w` × `h` as a PNG, keeping its transparent background. */
const shrink = (source: HTMLCanvasElement, w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return source.toDataURL('image/png');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return c.toDataURL('image/png');
};

@Injectable({ providedIn: 'root' })
export class AvatarRender {
  private modules: Promise<{ THREE: typeof T; builder: typeof import('./figure-builder'); post: typeof import('./avatar-post') | null } | null> | null = null;
  private renderer: T.WebGLRenderer | null = null;
  /** The room light for this renderer, made once and reused for every picture. */
  private env: T.Texture | null = null;
  /** Smooth edges and the outline, made once for this renderer (null when they couldn't load). */
  private composer: import('./avatar-post').PictureComposer | null = null;
  /** Loads the picture effects; a test can swap it to check pictures still draw without them. */
  loadPost: () => Promise<typeof import('./avatar-post')> = () => import('./avatar-post');
  private memory = new Map<string, string>();
  private pending = new Map<string, Promise<string | null>>();
  /** One picture at a time keeps the phone responsive and the 3D memory small. */
  private queue: Promise<unknown> = Promise.resolve();
  private unavailable = false;

  /** The picture for these choices, kit and size (CSS pixels), or null when 3D isn't available. */
  picture(figure: Figure, kit: Kit = DEFAULT_KIT, mode: PictureMode = 'bust', px = 96): Promise<string | null> {
    if (this.unavailable) return Promise.resolve(null);
    const key = figureKey(figure, kit, (mode === 'bust' ? 10000 : 20000) + px);
    const kept = this.memory.get(key);
    if (kept) return Promise.resolve(kept);
    const running = this.pending.get(key);
    if (running) return running;
    const job = (async () => {
      const saved = await cachedPicture(key);
      if (saved) { this.memory.set(key, saved); return saved; }
      const drawn = await this.enqueue(() => this.draw(figure, kit, mode, px));
      if (drawn) { this.memory.set(key, drawn); void savePicture(key, drawn); }
      return drawn;
    })().finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  private enqueue<R>(work: () => Promise<R>): Promise<R> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private load() {
    // The effects are a nice extra: if they fail to load, pictures are drawn without them.
    return (this.modules ??= Promise.all([import('three'), import('./figure-builder'), this.loadPost().catch(() => null)])
      .then(([THREE, builder, post]) => ({ THREE, builder, post }))
      .catch(() => null));
  }

  private makeRenderer(THREE: typeof T, builder: typeof import('./figure-builder')) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    builder.tuneRenderer(THREE, r);
    r.setClearColor(0x000000, 0);
    // If the phone takes the 3D memory back, draw a fresh renderer for the next picture.
    r.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); this.drop(); });
    return r;
  }

  /** Frees the renderer and everything made for it; the next picture starts fresh. */
  private drop() {
    this.composer?.dispose();
    this.composer = null;
    this.env?.dispose();
    this.env = null;
    this.renderer?.dispose();
    this.renderer = null;
  }

  private async draw(figure: Figure, kit: Kit, mode: PictureMode, px: number): Promise<string | null> {
    const m = await this.load();
    if (!m) { this.unavailable = true; return null; }
    const { THREE, builder, post } = m;
    try {
      this.renderer ??= this.makeRenderer(THREE, builder);
      this.env ??= builder.roomEnvironment(THREE, this.renderer);
      if (post && !this.composer) this.composer = post.makePictureComposer(this.renderer);
      const size = Math.min(640, Math.round(px * Math.min(2, window.devicePixelRatio || 2)));
      const w = mode === 'bust' ? size : Math.round(size * 0.8);
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, size, false);
      const { scene, camera } = builder.stage(THREE, w / size, this.env);
      const fig = builder.buildFigure(THREE, mode === 'bust' ? { ...figure, pose: 'stand' } : figure, kit);
      fig.rotation.y = -0.2;
      scene.add(fig);
      if (mode === 'bust') {
        scene.getObjectByName('shadow')?.removeFromParent();
        camera.position.set(0, 1.6, 1.58);
        camera.lookAt(0, 1.55, 0);
      } else {
        camera.position.set(0, 1.0, 4.9);
        camera.lookAt(0, 0.92, 0);
      }
      let url: string;
      if (this.composer) {
        // The effects draw into buffers without the canvas's own edge smoothing, so they draw at
        // twice the size and the picture is scaled down: smooth edges and a hairline outline.
        this.composer.render(scene, camera, w * 2, size * 2);
        url = shrink(this.renderer.domElement, w, size);
      } else {
        this.renderer.render(scene, camera);
        url = this.renderer.domElement.toDataURL('image/png');
      }
      scene.traverse(o => { const mesh = o as T.Mesh; (mesh.material as T.MeshBasicMaterial | undefined)?.map?.dispose(); });
      builder.disposeFigure(fig);
      return url && url.length > 200 ? url : null;
    } catch {
      this.drop();
      return null;
    }
  }
}
