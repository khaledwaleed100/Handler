import { ReportEntry } from '../../core/models';
import { matchTotals } from './report.page';

const entry = (over: Partial<ReportEntry>): ReportEntry => ({
  kind: 'match', at: '2026-12-12T18:00:00Z', from: 65, to: 66, limited: false,
  effects: { result: 1, skills: -0.4, attendance: 0, adjustment: 0 }, ...over
});

describe('matchTotals (the report line for a whole match)', () => {
  it('adds the parts up', () => {
    expect(matchTotals(entry({}))!.total).toBeCloseTo(0.6);
  });

  it('says so when rounding makes the shown change differ from the total (+0.06 shown as 6.5 → 6.6)', () => {
    const t = matchTotals(entry({}))!;
    expect(t.shown).toBe(1);
    expect(t.rounded).toBeTrue();
  });

  it('has nothing to explain when the shown change matches the total', () => {
    expect(matchTotals(entry({ from: 65, to: 65, effects: { result: 0.02, skills: -0.03, attendance: 0, adjustment: 0 } }))!.rounded).toBeFalse();
    expect(matchTotals(entry({ from: 65, to: 68, effects: { result: 3, skills: 0, attendance: 0, adjustment: 0 } }))!.rounded).toBeFalse();
  });

  it('leaves the rounding note to the "limited" line when the limit applied', () => {
    expect(matchTotals(entry({ from: 70, to: 67, limited: true, effects: { result: -10, skills: 0, attendance: 0, adjustment: 0 } }))!.rounded).toBeFalse();
  });

  it('has no totals for matches recorded before the parts were stored', () => {
    expect(matchTotals(entry({ effects: undefined }))).toBeNull();
  });
});
