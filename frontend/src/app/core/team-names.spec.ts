import { nameTeams, teamTitle } from './team-names';
import { attrs, player } from '../testing/fixtures';
import { en } from './i18n/en';

/** Same rules as the server's services/teamNames.js: these names show on the draft while it's made. */
describe('team names', () => {
  const t = (key: string, p?: Record<string, string | number>) => {
    const v = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], en);
    return typeof v === 'string' && p ? v.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? '')) : (v as string) ?? key;
  };

  it('needs players with ratings on both sides', () => {
    expect(nameTeams([], [player('b', { attrs: attrs() })])).toBeNull();
    expect(nameTeams([player('a', { attrs: attrs() })], [])).toBeNull();
    expect(nameTeams([player('a', { attrs: attrs() })], [player('b')])).toBeNull();
  });

  it('names a side after its most common crest and its best skill', () => {
    const a = [
      player('a1', { style: 'shark', attrs: attrs({ pace: 90 }) }),
      player('a2', { style: 'shark', attrs: attrs({ pace: 80 }) }),
      player('a3', { style: 'wall', attrs: attrs() })
    ];
    const b = [player('b1', { style: 'bear', attrs: attrs({ defence: 85 }) })];
    expect(nameTeams(a, b)).toEqual({ a: { animal: 'shark', trait: 'pace' }, b: { animal: 'bear', trait: 'defence' } });
  });

  it('never gives both sides the same name', () => {
    const a = [player('a1', { style: 'lion', attrs: attrs({ physical: 90 }) })];
    const b = [player('b1', { style: 'lion', attrs: attrs({ physical: 90, passing: 80 }) })];
    const names = nameTeams(a, b)!;
    expect(names.a).toEqual({ animal: 'lion', trait: 'physical' });
    expect(names.b).toEqual({ animal: 'lion', trait: 'passing' });
  });

  it('falls back to Team A / Team B without names', () => {
    expect(teamTitle(t, null, 'a')).toBe('Team A');
    expect(teamTitle(t, undefined, 'b')).toBe('Team B');
  });

  it('formats a name as "{trait} {animal}"', () => {
    const title = teamTitle(t, { a: { animal: 'shark', trait: 'pace' }, b: { animal: 'bear', trait: 'defence' } }, 'a');
    expect(title).toBe(`${t('tname.pace')} ${t('tname.shark')}`);
    expect(title).not.toContain('tname.');
  });
});
