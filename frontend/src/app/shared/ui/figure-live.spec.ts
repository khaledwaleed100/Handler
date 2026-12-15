import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FigureLiveComponent } from './figure-live.component';
import { DEFAULT_FIGURE } from '../../core/avatar/figure-options';
import { hasWebGL } from '../../core/avatar/testing/pixels';

/** Live 3D starts in software on test machines, which is slow. */
const SLOW = 60000;

type Controls = { maxPolarAngle: number; minDistance: number; azimuthAngle: number; dispose(): void };
type Live = { controls: Controls | null; renderer: { render(...a: unknown[]): void } | null };

const open = async () => {
  const fixture = TestBed.createComponent(FigureLiveComponent);
  fixture.componentRef.setInput('figure', DEFAULT_FIGURE);
  fixture.nativeElement.style.cssText = 'display:block;width:240px;height:300px';
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  for (let i = 0; i < 300 && !fixture.componentInstance.ready(); i++) await new Promise(r => setTimeout(r, 20));
  expect(fixture.componentInstance.ready()).withContext('3D ready').toBeTrue();
  return fixture;
};

const inside = (f: ComponentFixture<FigureLiveComponent>) => f.componentInstance as unknown as Live;
const canvasOf = (f: ComponentFixture<FigureLiveComponent>) => f.nativeElement.querySelector('canvas') as HTMLCanvasElement;

describe('Live avatar', () => {
  beforeEach(function () { if (!hasWebGL()) pending('no WebGL here'); });
  afterEach(() => document.querySelectorAll('app-figure-live').forEach(e => e.remove()));

  it('lets the page scroll on vertical swipes', async () => {
    const f = await open();
    expect(canvasOf(f).style.touchAction).toBe('pan-y');
    f.destroy();
  }, SLOW);

  it('never looks under the feet', async () => {
    const f = await open();
    const c = inside(f).controls!;
    expect(c.maxPolarAngle).toBeLessThanOrEqual(Math.PI / 2 + 0.12);
    expect(c.minDistance).toBeGreaterThanOrEqual(3.4);
    f.destroy();
  }, SLOW);

  it('still turns by dragging when animations are off', async () => {
    const real = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((q: string) => q.includes('reduced-motion') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList : real(q));
    const f = await open();
    const live = inside(f);
    const frames = spyOn(window, 'requestAnimationFrame').and.callThrough();
    const render = spyOn(live.renderer!, 'render').and.callThrough();
    const before = live.controls!.azimuthAngle;
    const canvas = canvasOf(f);
    const at = (type: string, x: number, target: EventTarget) => target.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: 150, bubbles: true }));
    at('pointerdown', 100, canvas);
    at('pointermove', 130, document);
    at('pointermove', 170, document);
    at('pointerup', 170, document);
    expect(live.controls!.azimuthAngle).not.toBeCloseTo(before, 3);
    expect(render).toHaveBeenCalled();
    expect(frames).not.toHaveBeenCalled();
    f.destroy();
  }, SLOW);

  it('frees the controls', async () => {
    const f = await open();
    const freed = spyOn(inside(f).controls!, 'dispose').and.callThrough();
    f.destroy();
    expect(freed).toHaveBeenCalled();
  }, SLOW);
});
