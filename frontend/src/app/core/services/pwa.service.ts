import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../api.service';
import { isIos } from './push.service';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type Platform = 'ios' | 'android' | 'other';

export const platformOf = (ua: string, iosCheck: () => boolean = isIos): Platform =>
  iosCheck() ? 'ios' : /Android/i.test(ua) ? 'android' : 'other';

/** What pressing "Install" did: installed, needs the iPhone guide, downloading the Android app, or only a hint. */
export type InstallResult = 'installed' | 'guide' | 'download' | 'hint' | 'dismissed';

/**
 * "Install app" support, the same everywhere it is offered (Home banner, Me, Settings).
 * Android: Chrome's install prompt when it offers one, otherwise the Android app download (if the
 * server has one). iPhone: no website may open "Add to Home Screen", so the caller shows the guide.
 */
@Injectable({ providedIn: 'root' })
export class PwaService {
  private api = inject(Api);
  private deferred: BeforeInstallPromptEvent | null = null;
  readonly installed = signal(window.matchMedia?.('(display-mode: standalone)').matches ?? false);
  readonly canPrompt = signal(false);
  readonly platform = platformOf(navigator.userAgent);
  /** Where the Android app can be downloaded (from the server's settings), or null. */
  readonly apkUrl = signal<string | null>(null);
  private apkLoaded = false;

  constructor() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferred = e as BeforeInstallPromptEvent;
      this.canPrompt.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.installed.set(true);
      this.canPrompt.set(false);
      this.deferred = null;
    });
  }

  /** Asks the server once for the Android download link (only on Android). */
  loadApkUrl() {
    if (this.apkLoaded || this.platform !== 'android') return;
    this.apkLoaded = true;
    this.api.settings().then(s => this.apkUrl.set(s.androidApkUrl ?? null)).catch(() => { this.apkLoaded = false; });
  }

  async install(): Promise<boolean> {
    if (!this.deferred) return false;
    await this.deferred.prompt();
    const { outcome } = await this.deferred.userChoice;
    this.deferred = null;
    this.canPrompt.set(false);
    return outcome === 'accepted';
  }

  /** The one "Install" action. Starts the download itself; the caller shows the guide or the hint. */
  async installOrDownload(): Promise<InstallResult> {
    if (this.deferred) return (await this.install()) ? 'installed' : 'dismissed';
    if (this.platform === 'ios') return 'guide';
    const apk = this.apkUrl();
    if (this.platform === 'android' && apk) { this.download(); return 'download'; }
    return 'hint';
  }

  download() {
    const apk = this.apkUrl();
    if (apk) location.href = apk;
  }
}
