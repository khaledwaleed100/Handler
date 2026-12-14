import { hidesNav } from './app.component';

describe('Which screens hide the bottom bar', () => {
  it('hides it on sign-in, join and forgot password, with or without more in the address', () => {
    for (const url of ['/login', '/login?returnUrl=%2Fhome', '/join/abc123', '/join/abc123?x=1', '/forgot', '/forgot#top']) {
      expect(hidesNav(url)).withContext(url).toBeTrue();
    }
  });

  it('hides it while rating a match', () => {
    expect(hidesNav('/matches/64b1f0c2a9d3/rate')).toBeTrue();
    expect(hidesNav('/matches/64b1f0c2a9d3/rate?step=2')).toBeTrue();
  });

  it('keeps it everywhere else, including look-alike addresses', () => {
    for (const url of ['/home', '/matches', '/matches/64b1f0c2a9d3', '/me?tab=profile', '/squad/abc', '/loginfoo', '/joined', '/forgotten', '/matches/abc/rated', '/x/matches/abc/rate', '/organizer/report/abc']) {
      expect(hidesNav(url)).withContext(url).toBeFalse();
    }
  });
});
