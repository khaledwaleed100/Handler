import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth.service';
import { I18n, TPipe } from './core/i18n/i18n.service';
import { PollService } from './core/services/poll.service';
import { IconComponent } from './shared/ui/icon.component';
import { OverlaysComponent } from './shared/ui/overlays.component';
import { LiveService } from './core/services/live.service';
import { PushService } from './core/services/push.service';
import { WakeService } from './core/wake.service';

/**
 * App shell: the screen plus one navigation bar, which sits at the bottom on
 * phones (thumb reach) and at the top on wide screens.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe, IconComponent, OverlaysComponent],
  template: `
    @if (showNav()) {
      <nav class="tabbar md:!bottom-auto md:top-0 md:border-b md:border-t-0" aria-label="Main">
        <div class="mx-auto flex max-w-2xl items-stretch">
          @for (tab of tabs(); track tab.path) {
            <a class="tab" [routerLink]="tab.path" routerLinkActive="on" [attr.aria-label]="tab.label | t">
              <app-icon [name]="tab.icon" [size]="24" />
              <span>{{ tab.label | t }}</span>
              @if (tab.path === '/vote' && polls.pendingVotes() > 0) { <span class="dot"></span> }
            </a>
          }
        </div>
      </nav>
    }
    <main class="md:pt-[var(--tabbar-h)]">
      <router-outlet />
    </main>
    <app-overlays />
  `
})
export class AppComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  polls = inject(PollService);

  private url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(e => (e as NavigationEnd).urlAfterRedirects)), { initialValue: '' });

  showNav = computed(() => this.auth.isLoggedIn() && !/^\/(login|join|forgot)|\/rate$/.test(this.url()));

  constructor() {
    inject(LiveService); // live updates while signed in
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
    const sw = inject(SwUpdate);
    if (sw.isEnabled) {
      let ready = false;
      sw.versionUpdates.pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY')).subscribe(() => (ready = true));
      this.router.events.pipe(filter(e => e instanceof NavigationStart)).subscribe(e => {
        if (ready) location.href = (e as NavigationStart).url;
      });
      setInterval(() => sw.checkForUpdate().catch(() => {}), 30 * 60 * 1000);
      // Back in the app: switch to a new version straight away, unless someone is typing.
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        const field = document.activeElement as HTMLInputElement | null;
        if (ready && !field?.value) location.reload();
        else sw.checkForUpdate().catch(() => {});
      });
    }
  }

  /**
   * The full-page loading screen (in index.html): closes with a welcome once the first screen is
   * up and the session is confirmed; comes back if the server later takes long to answer.
   */
  private runLoadingScreen() {
    const splash = (window as unknown as { handlerSplash?: { show(): void; done(greeting?: string): void } }).handlerSplash;
    if (!splash) return;
    const wake = inject(WakeService);
    const i18n = inject(I18n);
    let opened = false;
    let covering = false;
    effect(() => {
      const ready = !!this.url() && (!this.auth.provisional() || this.auth.offline());
      const slow = wake.since() !== null;
      untracked(() => {
        if (!opened) {
          if (!ready) return;
          opened = true;
          const name = this.auth.isLoggedIn() ? this.auth.user()?.name.split(' ')[0] : undefined;
          splash.done(name ? i18n.t('app.welcome', { name }) : '');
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

  tabs = computed(() => [
    { path: '/home', icon: 'home', label: 'nav.home' },
    { path: '/matches', icon: 'calendar', label: 'nav.matches' },
    { path: '/squad', icon: 'users', label: 'nav.squad' },
    { path: '/vote', icon: 'vote', label: 'nav.vote' },
    this.auth.isOrganizer()
      ? { path: '/organizer', icon: 'whistle', label: 'nav.organizer' }
      : { path: '/me', icon: 'user', label: 'nav.me' }
  ]);
}
