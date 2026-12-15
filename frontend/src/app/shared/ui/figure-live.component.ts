import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import type * as T from 'three';
import { DEFAULT_KIT, Figure, Kit } from '../../core/avatar/figure-options';
import { stillPlease } from '../../core/motion';

type Builder = typeof import('../../core/avatar/figure-builder');
type Rig = import('../../core/avatar/figure-builder').Rig;

/**
 * One live 3D avatar: it breathes and blinks, turns slowly, and turns with a finger or mouse drag.
 * Meant for the few places where the avatar is the star (the editor). Everywhere else avatars are
 * pictures (see AvatarRender). It draws only while it is on screen and the app is in front, stays
 * still for people who turned animations off (drag still turns it), and frees its 3D memory when it
 * goes away. While 3D loads, or if it can't run, whatever is placed inside shows instead.
 *   <app-figure-live [figure]="f"> <app-avatar …/> </app-figure-live>
 */
@Component({
  selector: 'app-figure-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'figure-live-box' },
  template: `
    <canvas #cv class="figure-live" [class.ready]="ready()" role="img" [attr.aria-label]="label()"
            (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)"></canvas>
    @if (!ready()) { <div class="figure-live-fallback"><ng-content /></div> }`
})
export class FigureLiveComponent {
  figure = input.required<Figure>();
  kit = input<Kit>(DEFAULT_KIT);
  label = input('');
  ready = signal(false);

  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  private three: typeof T | null = null;
  private builder: Builder | null = null;
  private renderer: T.WebGLRenderer | null = null;
  /** The room light, made once for this renderer. */
  private env: T.Texture | null = null;
  private scene: T.Scene | null = null;
  private camera: T.PerspectiveCamera | null = null;
  private root: T.Group | null = null;
  private rig: Rig | null = null;

  private frame = 0;
  private started = 0;
  private yaw = -0.35;
  private dragging = false;
  private lastX = 0;
  private onScreen = true;
  private destroyed = false;
  private still = stillPlease();

  constructor() {
    const destroy = inject(DestroyRef);
    // Load 3D once, then (re)build the figure whenever the choices or kit change.
    effect(() => {
      const f = this.figure(), k = this.kit();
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
      this.dispose();
    });
  }

  private async show(figure: Figure, kit: Kit) {
    try {
      if (!this.three) {
        const [THREE, builder] = await Promise.all([import('three'), import('../../core/avatar/figure-builder')]);
        if (this.destroyed) return;
        this.three = THREE;
        this.builder = builder;
      }
      const THREE = this.three!, builder = this.builder!;
      if (!this.renderer) {
        const canvas = this.canvas().nativeElement;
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
        canvas.addEventListener('webglcontextrestored', () => { void this.show(this.figure(), this.kit()); });
      }
      this.env ??= builder.roomEnvironment(THREE, this.renderer);
      if (!this.scene || !this.camera) {
        const { scene, camera } = builder.stage(THREE, 0.8, this.env);
        camera.position.set(0, 1.04, 5.9);
        camera.lookAt(0, 0.98, 0);
        this.scene = scene;
        this.camera = camera;
      }
      if (this.root) { this.root.removeFromParent(); builder.disposeFigure(this.root); }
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

  private resize() {
    if (!this.renderer || !this.camera) return;
    const box = this.host.nativeElement.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw((performance.now() - this.started) / 1000);
  }

  /** Draws the figure at time `t` seconds. */
  private draw(t: number) {
    if (!this.renderer || !this.scene || !this.camera || !this.root || !this.builder || !this.rig) return;
    this.builder.animate(this.rig, 'idle', this.still ? 0 : t);
    this.root.rotation.y = this.yaw + (this.still || this.dragging ? 0 : 0.25 * Math.sin(t * 0.5));
    this.renderer.render(this.scene, this.camera);
  }

  /** Runs the loop only while it is on screen and the app is in front. */
  private wake() {
    cancelAnimationFrame(this.frame);
    if (this.destroyed || !this.ready() || this.still || !this.onScreen || document.hidden) return;
    const tick = () => {
      this.draw((performance.now() - this.started) / 1000);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  down(e: PointerEvent) {
    this.dragging = true;
    this.lastX = e.clientX;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  move(e: PointerEvent) {
    if (!this.dragging) return;
    this.yaw += (e.clientX - this.lastX) * 0.012;
    this.lastX = e.clientX;
    if (this.still) this.draw(0);
  }
  up(e: PointerEvent) {
    this.dragging = false;
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
  }

  private dispose() {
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
