import { DISMISS_DAYS, platformOf, shouldShow } from './install-banner.component';

const DAY = 24 * 3600 * 1000;

describe('Install banner rules', () => {
  const now = Date.UTC(2026, 11, 14);

  it('shows on a phone in the browser that never closed it', () => {
    expect(shouldShow({ platform: 'android', installed: false, dismissedAt: null, now })).toBeTrue();
    expect(shouldShow({ platform: 'ios', installed: false, dismissedAt: null, now })).toBeTrue();
  });

  it('never shows on a computer or inside the installed app', () => {
    expect(shouldShow({ platform: 'other', installed: false, dismissedAt: null, now })).toBeFalse();
    expect(shouldShow({ platform: 'android', installed: true, dismissedAt: null, now })).toBeFalse();
  });

  it('stays away for two weeks after ✕, then comes back', () => {
    expect(shouldShow({ platform: 'ios', installed: false, dismissedAt: now - DAY, now })).toBeFalse();
    expect(shouldShow({ platform: 'ios', installed: false, dismissedAt: now - (DISMISS_DAYS + 1) * DAY, now })).toBeTrue();
  });

  it('tells phones apart', () => {
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; Pixel 8)', () => false)).toBe('android');
    expect(platformOf('anything', () => true)).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', () => false)).toBe('other');
  });
});
