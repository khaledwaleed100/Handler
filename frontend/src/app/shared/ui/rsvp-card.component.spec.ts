import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { RsvpCardComponent } from './rsvp-card.component';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n } from '../../core/i18n/i18n.service';
import { Ui } from '../../core/ui.service';
import { WeatherService } from '../../core/services/weather.service';
import { MatchWithPlayers, RsvpStatus } from '../../core/models';
import { deferred, match } from '../../testing/fixtures';

const ME = 'me';

describe('RsvpCardComponent (In / Out / waitlist)', () => {
  let fixture: ComponentFixture<RsvpCardComponent>;
  let api: jasmine.SpyObj<Api>;
  let ui: jasmine.SpyObj<Ui>;
  let emitted: MatchWithPlayers[];

  /** Ids of other players, to fill up a match. */
  const others = (n: number, prefix = 'p') => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

  function render(m: MatchWithPlayers) {
    fixture.componentRef.setInput('match', m);
    fixture.detectChanges();
  }
  const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('.grid.grid-cols-2 > button')) as HTMLButtonElement[];
  const inButton = () => buttons()[0];
  const outButton = () => buttons()[1];
  const change = () => { (fixture.nativeElement.querySelector('.rsvp-change') as HTMLButtonElement).click(); fixture.detectChanges(); };
  const text = () => (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const last = () => emitted[emitted.length - 1];

  beforeEach(() => {
    localStorage.setItem('lang', 'en');
    api = jasmine.createSpyObj<Api>('Api', ['rsvp']);
    ui = jasmine.createSpyObj<Ui>('Ui', ['haptic', 'error']);
    TestBed.configureTestingModule({
      imports: [RsvpCardComponent],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: api },
        { provide: Ui, useValue: ui },
        { provide: AuthService, useValue: { player: signal({ _id: ME }) } },
        { provide: WeatherService, useValue: { forecastAt: () => Promise.resolve(null) } }
      ]
    });
    TestBed.inject(I18n).set('en');
    fixture = TestBed.createComponent(RsvpCardComponent);
    emitted = [];
    fixture.componentInstance.changed.subscribe(m => emitted.push(m));
  });

  afterEach(() => document.querySelectorAll('.kick-ball').forEach(c => c.remove()));

  describe('labels', () => {
    it('offers "I\'m in" and "Can\'t make it" before you reply', () => {
      render(match({ rsvp: { confirmed: others(3), waitlist: [], out: [] } }));
      expect(inButton().textContent!.trim()).toBe("I'm in");
      expect(outButton().textContent!.trim()).toBe("Can't make it");
      expect(text()).toContain('3/10 in');
      expect(text()).toContain('7 spots left');
    });

    it('turns "I\'m in" into "Join waitlist" when the match is full', () => {
      render(match({ capacity: 4, rsvp: { confirmed: others(4), waitlist: ['w1'], out: [] } }));
      expect(inButton().textContent!.trim()).toBe('Join waitlist');
      expect(text()).toContain('1 waiting');
    });

    it('says "You\'re in" when you are confirmed, even if the match is full', () => {
      render(match({ capacity: 4, rsvp: { confirmed: [...others(3), ME], waitlist: [], out: [] }, myRsvp: 'in', myPlace: 'confirmed' }));
      expect(text()).toContain("You're in");
      expect(buttons().length).withContext('no answer buttons left to press').toBe(0);
    });

    it('brings the two answers back with "Change", and puts them away after an answer', async () => {
      render(match({ rsvp: { confirmed: [ME], waitlist: [], out: [] }, myRsvp: 'in', myPlace: 'confirmed' }));
      change();
      expect(inButton().getAttribute('aria-pressed')).toBe('true');
      expect(outButton().textContent!.trim()).toBe("Can't make it");
      inButton().click(); // the same answer: nothing is sent, it just closes
      fixture.detectChanges();
      expect(buttons().length).toBe(0);
      expect(api.rsvp).not.toHaveBeenCalled();
    });

    it('shows your place on the waitlist', () => {
      render(match({ capacity: 2, rsvp: { confirmed: others(2), waitlist: ['w1', ME], out: [] }, myRsvp: 'in', myPlace: 'waitlist' }));
      expect(text()).toContain("You're on the waitlist (#2)");
      change();
      expect(inButton().textContent!.trim()).toBe('On the waitlist');
    });

    it('says "You\'re out" and highlights Out after declining', () => {
      render(match({ rsvp: { confirmed: [], waitlist: [], out: [ME] }, myRsvp: 'out' }));
      expect(text()).toContain("You're out");
      change();
      expect(outButton().classList).toContain('btn-danger');
    });

    it('hides the In/Out buttons once the match is no longer upcoming', () => {
      render(match({ status: 'completed' }));
      expect(buttons().length).toBe(0);
    });
  });

  describe('replying', () => {
    async function reply(status: RsvpStatus) {
      await fixture.componentInstance.reply(status);
      fixture.detectChanges();
    }

    it('shows the guess at once, then the server\'s answer', async () => {
      const server = deferred<MatchWithPlayers>();
      api.rsvp.and.returnValue(server.promise);
      render(match({ rsvp: { confirmed: others(2), waitlist: [], out: [] } }));

      const done = fixture.componentInstance.reply('in');
      expect(emitted.length).toBe(1);
      expect(emitted[0].myPlace).toBe('confirmed');
      expect(emitted[0].rsvp.confirmed).toEqual(['p1', 'p2', ME]);
      expect(fixture.componentInstance.busy()).toBeTrue();
      expect(api.rsvp).toHaveBeenCalledOnceWith('m1', 'in');

      const fromServer = match({ myRsvp: 'in', myPlace: 'confirmed', rsvp: { confirmed: ['p1', 'p2', ME], waitlist: [], out: [] } });
      server.resolve(fromServer);
      await done;
      expect(last()).toBe(fromServer);
      expect(fixture.componentInstance.busy()).toBeFalse();
    });

    it('puts you on the waitlist when every spot is taken', async () => {
      api.rsvp.and.returnValue(new Promise(() => {}));
      render(match({ capacity: 2, rsvp: { confirmed: others(2), waitlist: ['w1'], out: [] } }));
      fixture.componentInstance.reply('in');
      expect(emitted[0].myPlace).toBe('waitlist');
      expect(emitted[0].rsvp.waitlist).toEqual(['w1', ME]);
      expect(emitted[0].rsvp.confirmed).toEqual(['p1', 'p2']);
    });

    it('frees your spot for the first person waiting when you drop out', async () => {
      api.rsvp.and.returnValue(new Promise(() => {}));
      render(match({ capacity: 2, rsvp: { confirmed: ['p1', ME], waitlist: ['w1', 'w2'], out: [] }, myRsvp: 'in', myPlace: 'confirmed' }));
      fixture.componentInstance.reply('out');
      expect(emitted[0].rsvp).toEqual({ confirmed: ['p1', 'w1'], waitlist: ['w2'], out: [ME] });
      expect(emitted[0].myRsvp).toBe('out');
      expect(emitted[0].myPlace).toBeNull();
    });

    it('moves you from Out back to In', async () => {
      api.rsvp.and.returnValue(new Promise(() => {}));
      render(match({ rsvp: { confirmed: ['p1'], waitlist: [], out: [ME] }, myRsvp: 'out' }));
      fixture.componentInstance.reply('in');
      expect(emitted[0].rsvp).toEqual({ confirmed: ['p1', ME], waitlist: [], out: [] });
    });

    it('does nothing when you tap the answer you already gave', async () => {
      render(match({ rsvp: { confirmed: [ME], waitlist: [], out: [] }, myRsvp: 'in', myPlace: 'confirmed' }));
      await reply('in');
      expect(api.rsvp).not.toHaveBeenCalled();
      expect(emitted).toEqual([]);
    });

    it('undoes the guess and shows the error when the server refuses', async () => {
      const err = new Error('Replies are closed');
      api.rsvp.and.returnValue(Promise.reject(err));
      const before = match({ rsvp: { confirmed: ['p1'], waitlist: [], out: [] } });
      render(before);
      await reply('in');
      expect(emitted.length).toBe(2);
      expect(emitted[0].myPlace).toBe('confirmed');
      expect(last()).toBe(before);
      expect(ui.error).toHaveBeenCalledOnceWith(err);
      expect(fixture.componentInstance.busy()).toBeFalse();
    });

    it('disables both buttons while a reply is being sent', async () => {
      api.rsvp.and.returnValue(new Promise(() => {}));
      render(match());
      inButton().click();
      fixture.detectChanges();
      expect(inButton().disabled).toBeTrue();
      expect(outButton().disabled).toBeTrue();
    });
  });
});
