import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { MatchPage } from './match.page';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n } from '../../core/i18n/i18n.service';
import { Ui } from '../../core/ui.service';
import { LiveEvent, LiveService } from '../../core/services/live.service';
import { ShareLinks } from '../../core/share-links.service';
import { MatchWithPlayers, TeamOption } from '../../core/models';
import { deferred, match, player } from '../../testing/fixtures';

/**
 * The organizer's team-maker (Teams tab of a match): suggested options, moving players
 * on the pitch, saving or publishing. The template is left out so these tests pin down
 * the page's state handling without pulling in the pitch, avatars and the rest.
 */
describe('MatchPage team-maker', () => {
  let fixture: ComponentFixture<MatchPage>;
  let page: MatchPage;
  let ratingsOn = signal(true);
  let api: jasmine.SpyObj<Api> & { cached: { match: jasmine.Spy }; remember: { match: jasmine.Spy } };
  let ui: jasmine.SpyObj<Ui>;
  let liveReload: ((e: LiveEvent) => void) | undefined;

  const ids = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3'];
  const confirmed = (over: Partial<MatchWithPlayers> = {}) => match({
    rsvp: { confirmed: ids, waitlist: [], out: [] },
    players: Object.fromEntries(ids.map(id => [id, player(id)])),
    ...over
  });
  const option = (teamA: string[], teamB: string[], balance = 95): TeamOption =>
    ({ teamA, teamB, strengthA: 70, strengthB: 69, balance, preferencesMet: 0, preferencesTotal: 0 });

  async function open(m: MatchWithPlayers) {
    api.match.and.resolveTo(m);
    fixture.componentRef.setInput('id', m._id);
    await page.ngOnInit();
  }

  beforeEach(() => {
    localStorage.setItem('lang', 'en');
    liveReload = undefined;
    ratingsOn = signal(true);
    api = Object.assign(
      jasmine.createSpyObj<Api>('Api', ['match', 'settings', 'players', 'favorites', 'suggestTeams', 'saveTeams', 'showNow']),
      { cached: { match: jasmine.createSpy('cached.match').and.returnValue(null) }, remember: { match: jasmine.createSpy('remember.match') } }
    );
    api.settings.and.resolveTo({ groupName: 'Friday 5s', lateGraceMinutes: 5 });
    api.players.and.resolveTo([]);
    api.favorites.and.resolveTo([]);
    api.showNow.and.returnValue(false);
    ui = jasmine.createSpyObj<Ui>('Ui', ['haptic', 'error', 'toast']);

    TestBed.configureTestingModule({
      imports: [MatchPage],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: api },
        { provide: Ui, useValue: ui },
        { provide: AuthService, useValue: { player: signal({ _id: 'org' }), isOrganizer: signal(true), ratingsOn } },
        { provide: LiveService, useValue: { on: (_: string[], reload: (e: LiveEvent) => void) => { liveReload = reload; } } },
        { provide: ShareLinks, useValue: { load: () => {}, url: (p: string) => p } }
      ]
    });
    TestBed.overrideComponent(MatchPage, { set: { template: '', imports: [] } });
    TestBed.inject(I18n).set('en');
    fixture = TestBed.createComponent(MatchPage);
    page = fixture.componentInstance;
  });

  it('starts the draft from the saved teams and benches everyone else who is in', async () => {
    await open(confirmed({ teamA: ['a1', 'a2'], teamB: ['b1'] }));
    expect(page.draftA()).toEqual(['a1', 'a2']);
    expect(page.draftB()).toEqual(['b1']);
    expect(page.bench()).toEqual(['a3', 'b2', 'b3']);
    expect(page.dirty()).toBeFalse();
  });

  it('opens on the Players tab before kick-off, and on Result once played', async () => {
    await open(confirmed());
    expect(page.tab()).toBe('players');
    expect(page.tabs()).toContain('teams');

    await open(confirmed({ kickedOff: true }));
    expect(page.tab()).toBe('result');
  });

  describe('Make teams', () => {
    it('asks the server for options and shows the first one', async () => {
      await open(confirmed());
      const extra = { x1: player('x1') };
      api.suggestTeams.and.resolveTo({
        options: [option(['a1', 'a2', 'a3'], ['b1', 'b2', 'b3'], 98), option(['a1', 'b2', 'a3'], ['b1', 'a2', 'b3'], 91)],
        players: extra
      });
      await page.suggest();

      expect(api.suggestTeams).toHaveBeenCalledOnceWith('m1');
      expect(page.options().length).toBe(2);
      expect(page.optionIndex()).toBe(0);
      expect(page.draftA()).toEqual(['a1', 'a2', 'a3']);
      expect(page.draftB()).toEqual(['b1', 'b2', 'b3']);
      expect(page.bench()).toEqual([]);
      expect(page.dirty()).toBeTrue();
      expect(page.players()['x1']).toBe(extra.x1);
      expect(page.busy()).toBeFalse();
    });

    it('switches the draft when another option is picked', async () => {
      await open(confirmed());
      api.suggestTeams.and.resolveTo({ options: [option(['a1'], ['b1']), option(['a2'], ['b2'])], players: {} });
      await page.suggest();
      page.pickOption(1);
      expect(page.optionIndex()).toBe(1);
      expect(page.draftA()).toEqual(['a2']);
      expect(page.draftB()).toEqual(['b2']);
    });

    it('ignores an option that does not exist', async () => {
      await open(confirmed());
      page.pickOption(3);
      expect(page.optionIndex()).toBeNull();
      expect(page.dirty()).toBeFalse();
    });

    it('shows the error and keeps the draft when the server fails', async () => {
      await open(confirmed({ teamA: ['a1'], teamB: ['b1'] }));
      const err = new Error('Not enough players');
      api.suggestTeams.and.rejectWith(err);
      await page.suggest();
      expect(ui.error).toHaveBeenCalledOnceWith(err);
      expect(page.draftA()).toEqual(['a1']);
      expect(page.options()).toEqual([]);
      expect(page.busy()).toBeFalse();
    });
  });

  it('a hand-made change on the pitch leaves the suggested options', async () => {
    await open(confirmed());
    api.suggestTeams.and.resolveTo({ options: [option(['a1', 'a2', 'a3'], ['b1', 'b2', 'b3'])], players: {} });
    await page.suggest();
    page.onPitchChange({ teamA: ['a1', 'a2', 'b3'], teamB: ['b1', 'b2', 'a3'] });
    expect(page.optionIndex()).toBeNull();
    expect(page.draftA()).toEqual(['a1', 'a2', 'b3']);
    expect(page.draftB()).toEqual(['b1', 'b2', 'a3']);
    expect(page.dirty()).toBeTrue();
  });

  describe('saving', () => {
    beforeEach(async () => {
      await open(confirmed());
      page.onPitchChange({ teamA: ['a1', 'a2', 'a3'], teamB: ['b1', 'b2', 'b3'] });
    });

    it('saves a draft without publishing', async () => {
      const saved = confirmed({ teamA: ['a1', 'a2', 'a3'], teamB: ['b1', 'b2', 'b3'], teamsPublished: false });
      api.saveTeams.and.resolveTo(saved);
      await page.saveTeams(false);
      expect(api.saveTeams).toHaveBeenCalledOnceWith('m1', ['a1', 'a2', 'a3'], ['b1', 'b2', 'b3'], false);
      expect(page.dirty()).toBeFalse();
      expect(page.match()).toBe(saved);
      expect(ui.toast).toHaveBeenCalledOnceWith('Saved');
    });

    it('publishes the teams', async () => {
      api.saveTeams.and.resolveTo(confirmed({ teamA: ['a1', 'a2', 'a3'], teamB: ['b1', 'b2', 'b3'], teamsPublished: true }));
      await page.saveTeams(true);
      expect(api.saveTeams.calls.mostRecent().args[3]).toBeTrue();
      expect(page.match()!.teamsPublished).toBeTrue();
      expect(ui.toast).toHaveBeenCalledOnceWith(TestBed.inject(I18n).t('match.published'));
    });

    it('keeps the unsaved draft when saving fails', async () => {
      const err = new Error('offline');
      api.saveTeams.and.rejectWith(err);
      await page.saveTeams(true);
      expect(ui.error).toHaveBeenCalledOnceWith(err);
      expect(page.dirty()).toBeTrue();
      expect(page.draftA()).toEqual(['a1', 'a2', 'a3']);
      expect(ui.toast).not.toHaveBeenCalled();
    });

    it('is busy while saving', async () => {
      const server = deferred<MatchWithPlayers>();
      api.saveTeams.and.returnValue(server.promise);
      const done = page.saveTeams(false);
      expect(page.busy()).toBeTrue();
      server.resolve(confirmed());
      await done;
      expect(page.busy()).toBeFalse();
    });
  });

  describe('live updates while editing', () => {
    it('someone replying does not wipe the teams being made', async () => {
      await open(confirmed());
      page.onPitchChange({ teamA: ['a1', 'b1'], teamB: ['a2', 'b2'] });

      const withNewcomer = confirmed({ rsvp: { confirmed: [...ids, 'n1'], waitlist: [], out: [] }, teamA: [], teamB: [] });
      api.match.and.resolveTo(withNewcomer);
      liveReload!({ topic: 'matches', id: 'm1', n: 1 });
      await fixture.whenStable();

      expect(page.match()).toBe(withNewcomer);
      expect(page.draftA()).toEqual(['a1', 'b1']);
      expect(page.draftB()).toEqual(['a2', 'b2']);
      expect(page.bench()).toEqual(['a3', 'b3', 'n1']);
    });

    it('takes the server\'s teams when nothing is being edited', async () => {
      await open(confirmed());
      api.match.and.resolveTo(confirmed({ teamA: ['a1'], teamB: ['b1'] }));
      liveReload!({ topic: 'matches', id: 'm1', n: 1 });
      await fixture.whenStable();
      expect(page.draftA()).toEqual(['a1']);
      expect(page.draftB()).toEqual(['b1']);
    });

    it('ignores updates about other matches', async () => {
      await open(confirmed());
      api.match.calls.reset();
      liveReload!({ topic: 'matches', id: 'other', n: 1 });
      expect(api.match).not.toHaveBeenCalled();
    });
  });

  it('drops the ratings tab when ratings are off, and shows what follows a match under the score', async () => {
    await open(confirmed({ status: 'completed', score: { a: 2, b: 1 } }));
    page.viewTab.set('ratings');
    expect(page.viewTabs()).toContain('ratings');
    expect(page.showAfterMatch()).toBeTrue();
    ratingsOn.set(false); // switched off while that tab is open
    expect(page.viewTabs()).not.toContain('ratings');
    expect(page.shownView()).toBe('score');
    expect(page.showAfterMatch()).toBeTrue();
    page.viewTab.set('lineup');
    expect(page.showAfterMatch()).toBeFalse();
  });

  describe('line-up walk-out', () => {
    it('plays everyone who is in, before there are teams', async () => {
      await open(confirmed());
      expect(page.walkout()).toEqual({ a: ids, b: [] });
    });

    it('plays the two teams once there are teams', async () => {
      await open(confirmed({ teamA: ['a1', 'a2'], teamB: ['b1'], teamsPublished: true }));
      expect(page.walkout()).toEqual({ a: ['a1', 'a2'], b: ['b1'] });
    });

    it('is not offered for a cancelled match, or with nobody in', async () => {
      await open(confirmed({ status: 'cancelled' }));
      expect(page.walkout()).toBeNull();
      await open(confirmed({ rsvp: { confirmed: [], waitlist: [], out: [] } }));
      expect(page.walkout()).toBeNull();
    });
  });

  it('switches the players coming between list and grid, and remembers it', async () => {
    localStorage.removeItem('match:grid');
    await open(confirmed());
    expect(page.playersGrid()).toBeFalse();
    page.togglePlayersGrid();
    expect(page.playersGrid()).toBeTrue();
    expect(localStorage.getItem('match:grid')).toBe('1');
    localStorage.removeItem('match:grid');
  });
});
