import { FIGURE_FIELDS, FIGURE_OPTIONS, DEFAULT_FIGURE } from '../../core/avatar/figure-options';
import { figureFromId } from '../../core/avatar/generated-figure';
import { en } from '../../core/i18n/en';
import { ar } from '../../core/i18n/ar';
import { EDITOR_GROUPS, sameFigure } from './avatar-editor.component';

const labels = (lang: unknown, field: string) => ((lang as { avatar: { opt: Record<string, Record<string, string>> } }).avatar.opt[field]) ?? {};

describe('Avatar editor', () => {
  it('offers every choice the server accepts, in both languages', () => {
    expect(EDITOR_GROUPS.map(g => g.field)).toEqual(FIGURE_FIELDS);
    for (const field of FIGURE_FIELDS) {
      for (const value of FIGURE_OPTIONS[field]) {
        expect(labels(en, field)[value]).withContext(`en ${field}.${value}`).toBeTruthy();
        expect(labels(ar, field)[value]).withContext(`ar ${field}.${value}`).toBeTruthy();
      }
    }
  });

  it('has a name for each part in both languages', () => {
    for (const lang of [en, ar]) {
      for (const field of FIGURE_FIELDS) expect((lang as unknown as { avatar: Record<string, string> }).avatar[field]).withContext(field).toBeTruthy();
    }
  });

  it('shows colour dots only for skin, hair colour, boots and shirt', () => {
    expect(EDITOR_GROUPS.filter(g => g.swatch).map(g => g.field)).toEqual(['skin', 'hairColour', 'boots', 'shirt']);
  });

  it('tells an unchanged avatar from a changed one', () => {
    const a = figureFromId('someone');
    expect(sameFigure(a, { ...a })).toBeTrue();
    expect(sameFigure(a, { ...a, hair: a.hair === 'quiff' ? 'fade' : 'quiff' })).toBeFalse();
    expect(sameFigure(null, a)).toBeFalse();
    expect(sameFigure(DEFAULT_FIGURE, undefined)).toBeFalse();
  });
});
