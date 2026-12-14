import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Platform, PwaService, platformOf } from '../../core/services/pwa.service';
import { Ui } from '../../core/ui.service';
import { IconComponent } from './icon.component';
import { InstallGuideComponent } from './install-guide.component';

const KEY = 'install:dismissedAt';
/** After ✕ the banner stays away this long (the card on Me stays). */
export const DISMISS_DAYS = 14;
const DAY = 24 * 3600 * 1000;

export { platformOf };

/** Shown only on a phone, only in the browser (not in the installed app), and on Home not soon after ✕. */
export const shouldShow = (o: { platform: Platform; installed: boolean; dismissedAt: number | null; now: number }) =>
  o.platform !== 'other' && !o.installed && (o.dismissedAt === null || o.now - o.dismissedAt > DISMISS_DAYS * DAY);

const readDismissed = (): number | null => {
  try { const v = Number(localStorage.getItem(KEY)); return v > 0 ? v : null; } catch { return null; }
};

/**
 * "Install The Handler" for phones that use it in the browser: a banner on top of Home (✕ hides it for
 * two weeks) and a card on Me that stays until the app is installed. One button whose
 * action fits the phone: Android opens Chrome's install prompt (or downloads the Android app when the
 * prompt isn't offered), iPhone shows where to tap "Add to Home Screen". Installed apps get match
 * reminders as notifications, which on iPhone only work once it's installed.
 */
@Component({
  selector: 'app-install-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IconComponent, InstallGuideComponent],
  template: `
    @if (visible()) {
      <aside class="card card-pad install-banner" [class.mb-4]="place() === 'home'" [class.mt-4]="place() === 'me'" [attr.aria-label]="'install.title' | t">
        <div class="flex items-start gap-3">
          <img src="assets/icons/icon-96x96.png" width="48" height="48" alt="" class="shrink-0 rounded-xl" />
          <div class="min-w-0 flex-1">
            <div class="font-black">{{ 'install.title' | t }}</div>
            <div class="text-sm muted">{{ (platform === 'ios' ? 'install.textIos' : 'install.text') | t }}</div>
          </div>
          @if (place() === 'home') {
            <button type="button" class="icon-btn -me-2 -mt-2 shrink-0" (click)="dismiss()" [attr.aria-label]="'app.close' | t"><app-icon name="x" [size]="18" /></button>
          }
        </div>
        <div class="mt-3 flex gap-2">
          <button type="button" class="btn btn-primary btn-sm flex-1" (click)="install()"><app-icon name="download" [size]="16" /> {{ 'install.button' | t }}</button>
          @if (platform === 'android' && apkUrl()) {
            <a class="btn btn-ghost btn-sm flex-1 whitespace-nowrap" [href]="apkUrl()" rel="noopener"><app-icon name="download" [size]="16" /> {{ 'install.apk' | t }}</a>
          }
        </div>
      </aside>
    }
    @if (guide()) { <app-install-guide (closed)="guide.set(false)" /> }`
})
export class InstallBannerComponent implements OnInit {
  private pwa = inject(PwaService);
  private ui = inject(Ui);
  private i18n = inject(I18n);

  /** 'home': the banner, which ✕ hides for a while. 'me': always there until the app is installed. */
  place = input<'home' | 'me'>('home');
  readonly platform = this.pwa.platform;
  private dismissedAt = signal(readDismissed());
  apkUrl = this.pwa.apkUrl;
  guide = signal(false);
  visible = computed(() => shouldShow({
    platform: this.platform, installed: this.pwa.installed(), now: Date.now(),
    dismissedAt: this.place() === 'me' ? null : this.dismissedAt()
  }));

  ngOnInit() { this.pwa.loadApkUrl(); }

  async install() {
    const result = await this.pwa.installOrDownload();
    if (result === 'guide') this.guide.set(true);
    else if (result === 'hint') this.ui.toast(this.i18n.t('me.installHint'), 'info', 7000);
  }

  dismiss() {
    const now = Date.now();
    try { localStorage.setItem(KEY, String(now)); } catch { /* private mode: hide for this visit only */ }
    this.dismissedAt.set(now);
    // It isn't gone: say where to find it again.
    this.ui.toast(this.i18n.t('install.later'), 'info', 6000);
  }
}
