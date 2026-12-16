import { slideDirection } from './slide';

describe('Screen slide direction', () => {
  it('goes forward into a deeper screen and back out of it', () => {
    expect(slideDirection(['matches'], ['matches', 'm1'])).toBe('forward');
    expect(slideDirection(['matches', 'm1'], ['matches'])).toBe('back');
  });

  it('slides towards the tab you picked', () => {
    expect(slideDirection(['home'], ['squad'])).toBe('forward');
    expect(slideDirection(['squad'], ['matches'])).toBe('back');
    expect(slideDirection(['me'], ['home'])).toBe('back');
  });
});
