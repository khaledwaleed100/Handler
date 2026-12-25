import { ChoiceSheetComponent } from './shared/ui/choice.component';
import { HintSheetComponent } from './shared/ui/hint-sheet.component';
import { PhotoViewerComponent } from './shared/ui/photo-viewer.component';
import { PullToRefreshDirective } from './shared/ui/pull-to-refresh.directive';
import { LevelUpComponent } from './shared/ui/level-up.component';
import { BackdropComponent } from './shared/ui/backdrop.component';
import { GlassTabsDirective } from './shared/ui/glass-tabs.directive';
import { startScrollReveal } from './core/reveal';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, NavigationError, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth.service';
import { I18n, TPipe } from './core/i18n/i18n.service';
import { IconComponent } from './shared/ui/icon.component';
import { OverlaysComponent } from './shared/ui/overlays.component';
import { InfoSheetComponent } from './shared/ui/info-sheet.component';
import { LiveService } from './core/services/live.service';
import { PushService } from './core/services/push.service';
import { WakeService } from './core/wake.service';
import { loadingScreen } from './core/loading-screen';

/**
 * App shell: the screen plus one navigation bar, which sits at the bottom on
 * phones (thumb reach) and at the top on wide screens.
 */
/** Screens that fill the whole page and have no bottom bar: sign-in, join, forgot password, and rating a match. */
export const hidesNav = (url: string) => /^\/(?:login|join|forgot)(?:[/?#]|$)/.test(url) || /^\/matches\/[^/?#]+\/rate(?:[?#]|$)/.test(url);

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoiceSheetComponent, RouterOutlet, RouterLink, RouterLinkActive, TPipe, IconComponent, OverlaysComponent, InfoSheetComponent, LevelUpComponent, HintSheetComponent, PhotoViewerComponent, PullToRefreshDirective, BackdropComponent, GlassTabsDirective],
  template: `
    @if (showNav()) {
      <div class="tabbar-fade" aria-hidden="true"></div>
      <nav class="tabbar" aria-label="Main">
        <div class="tabbar-track" appGlassTabs>
          <span class="tab-lens" aria-hidden="true"></span>
          @for (tab of tabs(); track tab.path) {
            <a class="tab" [routerLink]="tab.path" routerLinkActive="on" [attr.aria-label]="tab.label | t">
              <app-icon [name]="tab.icon" [size]="24" />
              <span>{{ tab.label | t }}</span>
            </a>
          }
        </div>
      </nav>
    }
    <!-- Faint footballs and soft lights drifting behind every screen, sign-in too. It lives here, not in each
         page, so it keeps floating smoothly from one screen to the next instead of starting over. -->
    @if (showBackdrop()) { <app-backdrop /> }
    <main class="md:pt-[var(--tabbar-top-space)]" [pullToRefresh]="reopen">
      <!-- Pulling down on a screen without its own refresh opens it again, which loads it fresh. -->
      @if (outlet()) { <router-outlet /> }
    </main>
    <app-overlays />
    <app-info-sheet />
    <app-level-up />
    <app-choice-sheet />
    <app-hint-sheet />
    <app-photo-viewer />
  `
})
export class AppComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private i18n = inject(I18n);

  private url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(e => (e as NavigationEnd).urlAfterRedirects)), { initialValue: '' });

  showNav = computed(() => this.auth.isLoggedIn() && !hidesNav(this.url()));
  /** Everywhere but the rating screen, which stays plain so nothing distracts from the answers. */
  showBackdrop = computed(() => this.showNav() || /^\/(?:login|join|forgot)(?:[/?#]|$)/.test(this.url()));

  outlet = signal(true);
  /** Opens the current screen again (not the whole app), unless someone is typing in it. */
  readonly reopen = async () => {
    const field = document.activeElement as HTMLInputElement | null;
    if (field?.value && /^(INPUT|TEXTAREA)$/.test(field.tagName)) return;
    this.outlet.set(false);
    await new Promise(r => setTimeout(r));
    this.outlet.set(true);
  };

  /** True when coming back to the app is about to reload it for a new version. */
  private reloadsOnReturn = () => false;

  constructor() {
    // Returning to the app after a long time away (without it having been closed): greet them.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) queueMicrotask(() => { if (!this.reloadsOnReturn()) loadingScreen()?.greet(this.greeting()); });
    });
    inject(LiveService); // live updates while signed in
    startScrollReveal();
    this.runLoadingScreen();
    // Once the session is confirmed, make sure this phone gets this person's notifications.
    const push = inject(PushService);
    let syncedFor = '';
    effect(() => {
      const id = this.auth.token() ? this.auth.user()?._id : undefined;
      if (!id) syncedFor = '';
      else if (id !== syncedFor) { syncedFor = id; push.sync(); }
    });
    // After a deploy, phones keep running the old version until reloaded.
    // When a new version is downloaded, switch to it on the next screen change,
    // so nobody loses what they were typing.
    // A screen of an old version that's gone from the server after a deploy: open the new
    // version on that screen (once; if it fails again, the normal error shows).
    this.router.events.pipe(filter((e): e is NavigationError => e instanceof NavigationError)).subscribe(e => {
      const msg = String((e.error as Error)?.message || e.error);
      if (!/dynamically imported module|Importing a module script failed|Loading chunk|error loading dynamically/i.test(msg)) return;
      try {
        if (Date.now() - Number(sessionStorage.getItem('chunkReload') || 0) < 20000) return;
        sessionStorage.setItem('chunkReload', String(Date.now()));
      } catch { /* storage blocked: still reload once */ }
      location.assign(e.url);
    });
    const sw = inject(SwUpdate);
    if (sw.isEnabled) {
      let ready = false;
      sw.versionUpdates.pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY')).subscribe(() => (ready = true));
      this.router.events.pipe(filter(e => e instanceof NavigationStart)).subscribe(e => {
        if (ready) location.href = (e as NavigationStart).url;
      });
      setInterval(() => sw.checkForUpdate().catch(() => {}), 30 * 60 * 1000);
      // The phone's saved copy of the app is broken (an update was cut off half-way): start over
      // from the server, so nobody stays stuck on an error.
      sw.unrecoverable.subscribe(async () => {
        try { for (const key of await caches.keys()) await caches.delete(key); } catch { /* nothing saved */ }
        location.reload();
      });
      // Back in the app: switch to a new version straight away, unless someone is typing.
      this.reloadsOnReturn = () => ready && !(document.activeElement as HTMLInputElement | null)?.value;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        const field = document.activeElement as HTMLInputElement | null;
        if (ready && !field?.value) location.reload(); // the fresh load greets them
        else sw.checkForUpdate().catch(() => {});
      });
    }
  }

  /**
   * The full-page loading screen (in index.html): closes with a welcome once the first screen is
   * up and the session is confirmed; comes back if the server later takes long to answer.
   */
  private runLoadingScreen() {
    const splash = loadingScreen();
    if (!splash) return;
    const wake = inject(WakeService);
    let opened = false;
    let covering = false;
    effect(() => {
      const ready = !!this.url() && (!this.auth.provisional() || this.auth.offline());
      const slow = wake.since() !== null;
      untracked(() => {
        if (!opened) {
          if (!ready) return;
          opened = true;
          splash.done(this.greeting()); // shown only after 8+ hours away
        } else if (slow && !covering) {
          covering = true;
          splash.show();
        } else if (!slow && covering) {
          covering = false;
          splash.done();
        }
      });
    });
  }

  /** "Welcome back, <their first name>" for whoever is signed in on this phone. */
  private greeting() {
    const name = this.auth.isLoggedIn() ? this.auth.user()?.name.split(' ')[0] : undefined;
    return name ? this.i18n.t('app.welcome', { name }) : '';
  }

  tabs = computed(() => [
    { path: '/home', icon: 'home', label: 'nav.home' },
    { path: '/matches', icon: 'calendar', label: 'nav.matches' },
    { path: '/squad', icon: 'users', label: 'nav.squad' },
    this.auth.isOrganizer()
      ? { path: '/organizer', icon: 'whistle', label: 'nav.organizer' }
      : { path: '/me', icon: 'user', label: 'nav.me' }
  ]);
}
