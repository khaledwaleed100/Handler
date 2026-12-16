import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PopupService, backThroughSteps, releaseSheet } from './popup.service';

describe('PopupService and backThroughSteps', () => {
  let popups: PopupService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    popups = TestBed.inject(PopupService);
  });

  afterEach(() => {
    Object.assign(document.body.style, { position: '', top: '', left: '', right: '' });
  });

  it('a pop-up locks the page behind it and Back closes it', () => {
    let closed = false;
    const close = () => { closed = true; popups.closed(close); };
    popups.open(close);
    expect(document.body.style.position).toBe('fixed');
    expect(popups.dismissTop()).toBeTrue();
    expect(closed).toBeTrue();
    expect(document.body.style.position).toBe('');
    expect(popups.dismissTop()).toBeFalse();
  });

  it('something that is not a pop-up does not lock the page', () => {
    const back = () => popups.closed(back);
    popups.open(back, { lock: false });
    expect(document.body.style.position).toBe('');
    popups.dismissTop();
  });

  it('registering the same handler twice only counts once', () => {
    let calls = 0;
    const back = () => { calls += 1; popups.closed(back); };
    popups.open(back, { lock: false });
    popups.open(back, { lock: false });
    popups.dismissTop();
    expect(calls).toBe(1);
    expect(popups.dismissTop()).toBeFalse();
  });

  it('a pop-up opened over a step is closed first, and the page stays locked until the last pop-up goes', () => {
    const step = signal(2);
    TestBed.runInInjectionContext(() => backThroughSteps(step, s => (s > 0 ? s - 1 : null)));
    TestBed.tick();
    const sheet = () => popups.closed(sheet);
    popups.open(sheet);
    expect(document.body.style.position).toBe('fixed');
    popups.dismissTop(); // the pop-up
    expect(document.body.style.position).toBe('');
    expect(step()).toBe(2);
    popups.dismissTop(); // then the step
    expect(step()).toBe(1);
  });

  it('Back goes to the previous step, one at a time, and stops being handled on the first one', () => {
    const step = signal(2);
    TestBed.runInInjectionContext(() => backThroughSteps(step, s => (s > 0 ? s - 1 : null)));
    TestBed.tick();
    expect(popups.dismissTop()).toBeTrue();
    expect(step()).toBe(1);
    TestBed.tick();
    expect(popups.dismissTop()).toBeTrue();
    expect(step()).toBe(0);
    TestBed.tick();
    // On the first step nothing is left to undo: Back leaves the screen as usual.
    expect(popups.dismissTop()).toBeFalse();
  });

  it('starts being handled when a later step is reached', () => {
    const step = signal(0);
    TestBed.runInInjectionContext(() => backThroughSteps(step, s => (s > 0 ? s - 1 : null)));
    TestBed.tick();
    expect(popups.dismissTop()).toBeFalse();
    step.set(1);
    TestBed.tick();
    expect(popups.dismissTop()).toBeTrue();
    expect(step()).toBe(0);
  });
});

describe('Dragging a sheet down', () => {
  it('closes on a quick flick, even a short one', () => {
    expect(releaseSheet(40, 0.9, 500)).toBe('close');
  });
  it('closes when dragged past about a third of its height', () => {
    expect(releaseSheet(200, 0.1, 500)).toBe('close');
  });
  it('springs back after a slow, short drag or a drag upwards', () => {
    expect(releaseSheet(100, 0.2, 500)).toBe('stay');
    expect(releaseSheet(-30, -1, 500)).toBe('stay');
  });
});
