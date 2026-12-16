import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GlassTabsDirective, lensBox, nextCompact } from './glass-tabs.directive';
import { luminance } from '../../core/avatar/testing/pixels';

@Component({
  imports: [GlassTabsDirective],
  template: `
    <nav class="tabbar-test">
      <div appGlassTabs class="track" style="position: relative; display: flex; width: 400px">
        <span class="tab-lens"></span>
        @for (t of tabs(); track t) { <a class="tab" [class.on]="t === active()" style="flex: 1; height: 40px">{{ t }}</a> }
      </div>
    </nav>`
})
class Host {
  tabs = signal(['home', 'matches', 'squad', 'me']);
  active = signal('squad');
}

const settle = () => new Promise(r => setTimeout(r, 0));

describe('Glass tab bar', () => {
  let fixture: ComponentFixture<Host>;
  const track = () => fixture.nativeElement.querySelector('.track') as HTMLElement;
  const lens = () => ({ x: track().style.getPropertyValue('--lens-x'), w: track().style.getPropertyValue('--lens-w') });

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await settle();
  });
  afterEach(() => {
    document.documentElement.removeAttribute('dir');
    fixture.destroy();
    fixture.nativeElement.remove();
  });

  it('puts the lens on the active tab', () => {
    const tabs = fixture.nativeElement.querySelectorAll('.tab') as NodeListOf<HTMLElement>;
    expect(lensBox(track(), tabs[2])).toEqual({ x: 200, w: 100 });
    track().dir = 'rtl';
    // Right to left, the first tab sits on the right.
    expect(lensBox(track(), tabs[0])).toEqual({ x: 300, w: 100 });
  });

  it('moves the lens when the active tab or the tab list changes', async () => {
    expect(lens()).toEqual({ x: '200px', w: '100px' });
    fixture.componentInstance.active.set('home');
    fixture.detectChanges();
    await settle();
    expect(lens().x).toBe('0px');
    fixture.componentInstance.tabs.set(['home', 'matches', 'squad']);
    fixture.detectChanges();
    await settle();
    expect(parseFloat(lens().w)).toBeCloseTo(133.33, 0); // layout widths are whole pixels
  });

  it('follows a switch to Arabic', async () => {
    expect(lens().x).toBe('200px');
    document.documentElement.dir = 'rtl';
    await settle();
    expect(lens().x).toBe('100px');
  });

  it('shrinks on the way down and comes back on the way up', () => {
    expect(nextCompact(false, 100, 120)).toBeTrue();
    expect(nextCompact(true, 120, 116)).toBeTrue();
    expect(nextCompact(true, 120, 100)).toBeFalse();
    expect(nextCompact(true, 80, 40)).toBeFalse();
    expect(nextCompact(false, 0, 40)).toBeFalse();
  });
});

/** A CSS colour (any syntax the browser accepts) as 0–255 channels and alpha 0–1. */
const resolve = (css: string) => {
  const probe = document.createElement('i');
  probe.style.color = css;
  document.body.appendChild(probe);
  const got = getComputedStyle(probe).color;
  probe.remove();
  const nums = (got.match(/[\d.]+/g) ?? []).map(Number);
  if (got.startsWith('color(srgb')) return { r: nums[0] * 255, g: nums[1] * 255, b: nums[2] * 255, a: nums[3] ?? 1 };
  return { r: nums[0], g: nums[1], b: nums[2], a: nums[3] ?? 1 };
};

type Rgba = ReturnType<typeof resolve>;
const over = (top: Rgba, under: { r: number; g: number; b: number }) => ({
  r: top.r * top.a + under.r * (1 - top.a),
  g: top.g * top.a + under.g * (1 - top.a),
  b: top.b * top.a + under.b * (1 - top.a)
});
const contrast = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('Glass tab bar contrast', () => {
  afterEach(() => document.documentElement.classList.remove('dark'));

  for (const theme of ['light', 'dark']) {
    it(`keeps labels readable over anything (${theme})`, () => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      const muted = resolve('var(--text-muted)'), strong = resolve('var(--primary-strong)');
      const lensFill = resolve('var(--lens-fill)');
      expect(lensFill.a).withContext('lens fill is defined').toBeGreaterThan(0);
      for (const stop of ['--glass-top', '--glass-bottom']) {
        const fill = resolve(`var(${stop})`);
        expect(fill.a).withContext(`${stop} is defined`).toBeGreaterThan(0);
        for (const [name, under] of [['white', { r: 255, g: 255, b: 255 }], ['black', { r: 0, g: 0, b: 0 }]] as const) {
          const bar = over(fill, under);
          expect(contrast(muted, bar)).withContext(`${theme} ${stop} over ${name}: tab label`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(strong, over(lensFill, bar))).withContext(`${theme} ${stop} over ${name}: active tab`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});
