import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ThemeService } from './theme.service';

describe('Theme switch', () => {
  afterEach(() => document.documentElement.classList.remove('theme-switching'));

  it('switches every colour in the same frame, then lets transitions back', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const theme = TestBed.inject(ThemeService);
    const root = document.documentElement;
    TestBed.tick(); // the starting theme (this computer's own setting) is on the page before we switch
    const was = theme.theme();
    theme.set(was === 'dark' ? 'light' : 'dark');
    TestBed.tick();
    expect(root.classList.contains('theme-switching')).toBeTrue();
    expect(root.classList.contains('dark')).toBe(was !== 'dark');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r))));
    expect(root.classList.contains('theme-switching')).toBeFalse();
    theme.set(was);
    TestBed.tick();
  });
});
