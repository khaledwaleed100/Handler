import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import type * as T from 'three';
import type CameraControls from 'camera-controls';
import { FIGURE_FIELDS, Figure, Kit, figureKit } from '../../core/avatar/figure-options';
import { stillPlease } from '../../core/motion';

type Builder = typeof import('../../core/avatar/figure-builder');
type Rig = import('../../core/avatar/figure-builder').Rig;
type PoseSnapshot = import('../../core/avatar/figure-builder').PoseSnapshot;

/** How long the figure takes to move into a newly picked pose (ms). */
const BLEND_MS = 350;
/** How long after the last touch the view settles back to the whole figure (ms). */
const SETTLE_MS = 3000;
/** Same choices apart from the pose, and the same kit: only the pose needs to change. */
const onlyPose = (a: Figure, b: Figure, ka: Kit, kb: Kit) =>
  FIGURE_FIELDS.every(k => k === 'pose' || a[k] === b[k]) && ka.shirt === kb.shirt && ka.shorts === kb.shorts && ka.socks === kb.socks;

/** How far the figure sways on its own while nobody is touching it (radians). */
const SWAY = 0.25;
/** Where the camera looks: the middle of a standing figure. */
const AIM = { x: 0, y: 0.98, z: 0 };

/**
 * One live 3D avatar: it breathes and blinks, sways slowly, and turns with a finger or mouse drag
 * (with a little momentum), with a small pinch or wheel zoom towards the head. A tap plays its emote.
 * Meant for the few places where the avatar is the star (the editor). Everywhere else avatars are
 * pictures (see AvatarRender). It draws only while it is on screen and the app is in front, stays
 * still for people who turned animations off (dragging still turns it), and frees its 3D memory
 * when it goes away. While 3D loads, or if it can't run, whatever is placed inside shows instead.
 *   <app-figure-live [figure]="f"> <app-avatar …/> </app-figure-live>
 */
@Component({
  selector: 'app-figure-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'figure-live-box' },
  template: `
    <canvas #cv class="figure-live" [class.ready]="ready()" role="img" [attr.aria-label]="label()"></canvas>
    @if (!ready()) { <div class="figure-live-fallback"><ng-content /></div> }`
})
export class FigureLiveComponent {
  figure = input.required<Figure>();
  /** The kit to wear; by default the player's own shirt. */
  kit = input<Kit | null>(null);
  label = input('');
  ready = signal(false);

  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  private three: typeof T | null = null;
  private builder: Builder | null = null;
  private Controls: typeof CameraControls | null = null;
  private renderer: T.WebGLRenderer | null = null;
  /** The room light, made once for this renderer. */
  private env: T.Texture | null = null;
  private scene: T.Scene | null = null;
  private camera: T.PerspectiveCamera | null = null;
  private lights: T.Group | null = null;
  private controls: CameraControls | null = null;
  private root: T.Group | null = null;
  private rig: Rig | null = null;
  /** What is on screen now, to tell a new pose from a new figure. */
  private shown: { figure: Figure; kit: Kit } | null = null;
  /** A pose change in progress: where the figure was when it started. */
  private blend: { from: PoseSnapshot; start: number } | null = null;
  /** An emote being played, and when it began. */
  private emote: { clip: import('../../core/avatar/figure-builder').Clip; start: number } | null = null;
  /** Where the view settles back to after a pinch or a turn up or down. */
  private home = { distance: 0, polar: 0 };
  private settle = 0;

  private frame = 0;
  private started = 0;
  private last = 0;
  /** The sway's current size: it fades out while someone holds the avatar and back after. */
  private sway = SWAY;
  private held = false;
  private onScreen = true;
  private destroyed = false;
  private still = stillPlease();

  constructor() {
    const destroy = inject(DestroyRef);
    // Load 3D once, then (re)build the figure whenever the choices or kit change.
    effect(() => {
      const f = this.figure(), k = this.kit() ?? figureKit(f);
      untracked(() => void this.show(f, k));
    });
    const seen = new IntersectionObserver(entries => { this.onScreen = entries[0]?.isIntersecting ?? true; this.wake(); });
    seen.observe(this.host.nativeElement);
    const size = new ResizeObserver(() => this.resize());
    size.observe(this.host.nativeElement);
    const visibility = () => this.wake();
    document.addEventListener('visibilitychange', visibility);
    destroy.onDestroy(() => {
      this.destroyed = true;
      seen.disconnect();
      size.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      cancelAnimationFrame(this.frame);
      clearTimeout(this.settle);
      this.dispose();
    });
  }

  private async show(figure: Figure, kit: Kit) {
    try {
      if (!this.three) {
        const [THREE, builder, controls] = await Promise.all([
          import('three'), import('../../core/avatar/figure-builder'), import('camera-controls')
        ]);
        await builder.loadModel(THREE);
        if (this.destroyed) return;
        controls.default.install({ THREE });
        this.three = THREE;
        this.builder = builder;
        this.Controls = controls.default;
      }
      const THREE = this.three!, builder = this.builder!;
      const canvas = this.canvas().nativeElement;
      if (!this.renderer) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        builder.tuneRenderer(THREE, this.renderer);
        this.renderer.setClearColor(0x000000, 0);
        canvas.addEventListener('webglcontextlost', e => {
          e.preventDefault();
          this.ready.set(false);
          cancelAnimationFrame(this.frame);
          // The room light lived in the lost memory: build it again when the context comes back.
          this.env = null;
          this.scene = null;
        });
        canvas.addEventListener('webglcontextrestored', () => { void this.show(this.figure(), this.kit() ?? figureKit(this.figure())); });
      }
      this.env ??= builder.roomEnvironment(THREE, this.renderer);
      if (!this.scene || !this.camera) {
        const { scene, camera, lights } = builder.stage(THREE, 0.8, this.env);
        this.scene = scene;
        this.camera = camera;
        this.lights = lights;
        this.controls?.dispose();
        this.controls = this.makeControls(THREE, camera, canvas);
      }
      // Only the pose changed: keep the figure and move it into the new pose.
      const was = this.shown;
      this.emote = null;
      if (this.root && this.rig && was && onlyPose(was.figure, figure, was.kit, kit) && builder.blendable(was.figure.pose, figure.pose)) {
        this.shown = { figure, kit };
        if (!this.still) this.blend = { from: builder.snapshotPose(this.rig), start: performance.now() };
        this.rig.pose = figure.pose;
        this.draw(this.still ? 0 : (performance.now() - this.started) / 1000);
        return;
      }
      this.blend = null;
      if (this.root) { this.root.removeFromParent(); builder.disposeFigure(this.root); }
      this.shown = { figure, kit };
      this.root = builder.buildFigure(THREE, figure, kit);
      this.rig = this.root.userData['rig'];
      this.scene.add(this.root);
      this.started = performance.now();
      this.resize();
      this.draw(0);
      this.ready.set(true);
      this.wake();
    } catch {
      this.ready.set(false); // can't draw 3D here: the fallback stays
    }
  }

  private makeControls(THREE: typeof T, camera: T.PerspectiveCamera, canvas: HTMLCanvasElement) {
    const C = this.Controls!;
    const c = new C(camera, canvas);
    c.setLookAt(0, 1.04, 5.9, AIM.x, AIM.y, AIM.z, false);
    // Start turned a little, as the figure always stood, so it doesn't face the camera flat.
    c.rotateAzimuthTo(0.35, false);
    // From a little above to just below eye level: nobody gets to look under the feet.
    c.minPolarAngle = Math.PI / 2 - 0.45;
    c.maxPolarAngle = Math.PI / 2 + 0.12;
    // A small zoom, always towards the middle of the figure, so a pinch can't push it out of frame.
    c.minDistance = 3.4;
    c.maxDistance = 6.4;
    this.home = { distance: c.distance, polar: c.polarAngle };
    // Turning and zooming only: no sliding the figure out of frame.
    c.mouseButtons.right = C.ACTION.NONE;
    c.mouseButtons.middle = C.ACTION.NONE;
    c.touches.two = C.ACTION.TOUCH_DOLLY;
    c.touches.three = C.ACTION.NONE;
    // A little momentum after letting go; none at all for people who turned animations off.
    c.smoothTime = this.still ? 0 : 0.25;
    c.draggingSmoothTime = this.still ? 0 : 0.12;
    // The library blocks all touch scrolling on its element. Let vertical swipes scroll the page,
    // so the avatar never traps someone scrolling past it; only sideways drags turn it.
    canvas.style.touchAction = 'pan-y';
    c.addEventListener('controlstart', () => { this.held = true; clearTimeout(this.settle); });
    c.addEventListener('controlend', () => { this.held = false; this.settleLater(); });
    canvas.addEventListener('wheel', () => this.settleLater(), { passive: true });
    // With animations off there is no loop: each drag or wheel step is applied and drawn at once.
    // A quick tap (not a drag) plays the emote.
    let down: { x: number; y: number; at: number } | null = null;
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, at: performance.now() }; });
    canvas.addEventListener('pointerup', e => {
      if (down && performance.now() - down.at < 350 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) this.play();
      down = null;
    });
    const step = () => { if (this.still && this.controls) { this.controls.update(1); this.draw(0); } };
    c.addEventListener('control', step);
    canvas.addEventListener('wheel', step, { passive: true });
    return c;
  }

  /** Plays the emote of the figure's pose once: a wave, a kick, a save or a celebration. */
  play() {
    if (this.still || this.emote || !this.rig || !this.builder) return;
    this.blend = { from: this.builder.snapshotPose(this.rig), start: performance.now() };
    this.emote = { clip: this.builder.EMOTE[this.rig.pose], start: performance.now() };
  }

  /** A while after the last touch, ease back to the whole figure (keeping the way it was turned). */
  private settleLater() {
    clearTimeout(this.settle);
    this.settle = window.setTimeout(() => {
      const c = this.controls;
      if (!c || this.held) return;
      const glide = !this.still;
      void c.setTarget(AIM.x, AIM.y, AIM.z, glide);
      void c.dollyTo(this.home.distance, glide);
      void c.rotatePolarTo(this.home.polar, glide);
      if (!glide) { c.update(1); this.draw(0); }
    }, SETTLE_MS);
  }

  private resize() {
    if (!this.renderer || !this.camera) return;
    const box = this.host.nativeElement.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw(this.still ? 0 : (performance.now() - this.started) / 1000);
  }

  /** Draws the figure at time `t` seconds. */
  private draw(t: number) {
    if (!this.renderer || !this.scene || !this.camera || !this.root || !this.builder || !this.rig) return;
    const playing = this.emote && (performance.now() - this.emote.start) / 1000;
    if (this.emote && playing! >= this.builder.CLIP_LENGTH[this.emote.clip]) {
      // Over: ease back from wherever the emote ended.
      this.blend = { from: this.builder.snapshotPose(this.rig), start: performance.now() };
      this.emote = null;
    }
    if (this.emote) this.builder.animate(this.rig, this.emote.clip, playing!);
    else this.builder.animate(this.rig, 'idle', t);
    if (this.blend) {
      const k = Math.min(1, (performance.now() - this.blend.start) / BLEND_MS);
      if (k >= 1) this.blend = null;
      else this.builder.blendPose(this.rig, this.blend.from, this.builder.snapshotPose(this.rig), k * k * (3 - 2 * k));
    }
    this.root.rotation.y = this.still ? 0 : this.sway * Math.sin(t * 0.5);
    // The lights turn with the camera, so the face stays lit from the viewer's side.
    if (this.lights && this.controls) this.lights.rotation.y = this.controls.azimuthAngle;
    this.renderer.render(this.scene, this.camera);
  }

  /** Runs the loop only while it is on screen and the app is in front. */
  private wake() {
    cancelAnimationFrame(this.frame);
    if (this.destroyed || !this.ready() || this.still || !this.onScreen || document.hidden) return;
    this.last = performance.now();
    const tick = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      // Fade the sway out while held, back in after, so the figure never jumps.
      this.sway += ((this.held ? 0 : SWAY) - this.sway) * Math.min(1, dt * 4);
      this.controls?.update(dt);
      this.draw((now - this.started) / 1000);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private dispose() {
    this.controls?.dispose();
    this.controls = null;
    if (this.root && this.builder) this.builder.disposeFigure(this.root);
    this.scene?.traverse(o => { (o as T.Mesh).material && ((o as T.Mesh).material as T.MeshBasicMaterial).map?.dispose(); });
    this.env?.dispose();
    this.env = null;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.root = null;
    this.rig = null;
  }
}
