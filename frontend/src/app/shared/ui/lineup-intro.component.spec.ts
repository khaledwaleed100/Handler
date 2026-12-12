import { TestBed } from '@angular/core/testing';
import { LineupIntroComponent } from './lineup-intro.component';
import { player } from '../../testing/fixtures';

/** The walk-out: which moments play, in order. The template is left out. */
describe('LineupIntroComponent', () => {
  function kinds(teamA: string[], teamB: string[]) {
    TestBed.overrideComponent(LineupIntroComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(LineupIntroComponent);
    fixture.componentRef.setInput('teamA', teamA);
    fixture.componentRef.setInput('teamB', teamB);
    fixture.componentRef.setInput('players', Object.fromEntries([...teamA, ...teamB].map(id => [id, player(id)])));
    const steps = fixture.componentInstance.steps().map(s => (s.kind === 'versus' ? s.kind : `${s.kind}:${s.side}`));
    fixture.destroy();
    return steps;
  }

  it('announces each side and its players, then both together', () => {
    expect(kinds(['a1'], ['b1'])).toEqual(['team:a', 'player:a', 'team:b', 'player:b', 'versus']);
  });

  it('has no second side when there are no teams yet', () => {
    expect(kinds(['a1', 'a2'], [])).toEqual(['team:a', 'player:a', 'player:a', 'versus']);
  });

  it('stays on the last screen until it is tapped', () => {
    jasmine.clock().install();
    TestBed.overrideComponent(LineupIntroComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(LineupIntroComponent);
    fixture.componentRef.setInput('teamA', ['a1']);
    fixture.componentRef.setInput('teamB', ['b1']);
    fixture.componentRef.setInput('players', { a1: player('a1'), b1: player('b1') });
    const walkout = fixture.componentInstance;
    let closed = 0;
    walkout.done.subscribe(() => closed++);
    fixture.detectChanges();

    jasmine.clock().tick(60000);
    expect(walkout.step().kind).toBe('versus');
    expect(closed).toBe(0);
    walkout.next();
    expect(closed).toBe(1);

    fixture.destroy();
    jasmine.clock().uninstall();
  });
});
