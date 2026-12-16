import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { AnnouncementSeen, OrganizerAnnouncement } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { LiveService } from '../../core/services/live.service';
import { Ui } from '../../core/ui.service';
import { AnnouncementCardComponent } from '../../shared/ui/announcement-card.component';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { CountUpDirective } from '../../shared/ui/count-up.directive';
import { IconComponent } from '../../shared/ui/icon.component';

const REMIND_GAP = 6 * 3600 * 1000;

/**
 * Organizer: announce an update, and watch who has read it. Each update shows a ring that fills as
 * people see it (live), and opens to show who has and who hasn't, with a reminder for the rest.
 */
@Component({
  selector: 'app-announce-admin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TPipe, IconComponent, AvatarComponent, SheetDirective, AnnouncementCardComponent, CountUpDirective],
  template: `
    <button type="button" class="btn btn-primary btn-block" (click)="openCompose()">
      <app-icon name="megaphone" [size]="18" /> {{ 'news.newUpdate' | t }}
    </button>

    <div class="stagger mt-3 flex flex-col gap-2">
      @for (a of list(); track a._id) {
        <article class="card announce-row">
          <button type="button" class="flex w-full items-center gap-3 p-3 text-start" (click)="toggle(a)" [attr.aria-expanded]="openId() === a._id">
            <span class="seen-ring" [style.--p]="ring(a)">
              <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="ring-bg" cx="22" cy="22" r="18" /><circle class="ring-fg" cx="22" cy="22" r="18" /></svg>
              <span class="ring-num num" [countUp]="a.seenCount"></span>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ a.title }}</span>
              <span class="block text-xs muted">
                {{ i18n.date(a.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }} · {{ 'news.seenOf' | t: { a: a.seenCount, b: a.total } }}
              </span>
              @if (a.pushed || a.emailed) {
                <span class="mt-1 flex gap-1">
                  @if (a.pushed) { <span class="chip !py-0 text-[10px]">{{ 'news.notified' | t }}</span> }
                  @if (a.emailed) { <span class="chip !py-0 text-[10px]">{{ 'news.emailed' | t }}</span> }
                </span>
              }
            </span>
            <app-icon name="chevron" class="muted transition-transform" [class.rotate-90]="openId() === a._id" />
          </button>

          @if (openId() === a._id) {
            <div class="announce-detail">
              @if (detail(); as d) {
                <div class="eyebrow">{{ 'news.seenWho' | t }} · {{ d.seen.length }}</div>
                <div class="mt-1.5 flex flex-wrap gap-1.5">
                  @for (p of d.seen; track p._id; let i = $index) {
                    <span class="reader" [class.fresh]="fresh().has(p._id)" [style.animation-delay.ms]="i * 40">
                      <app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="1.75" />{{ first(p.name) }}
                    </span>
                  } @empty { <span class="text-sm muted">{{ 'news.nobodyYet' | t }}</span> }
                </div>
                <div class="eyebrow mt-3">{{ 'news.notYet' | t }} · {{ d.notYet.length }}</div>
                <div class="mt-1.5 flex flex-wrap gap-1.5">
                  @for (p of d.notYet; track p._id; let i = $index) {
                    <span class="reader dim" [style.animation-delay.ms]="i * 40"><app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="1.75" />{{ first(p.name) }}</span>
                  } @empty { <span class="text-sm font-bold gold">✓ {{ 'news.everyoneSeen' | t }}</span> }
                </div>
                <div class="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" class="btn btn-sm btn-primary" [class.sent-pop]="reminded() === a._id" [disabled]="!d.notYet.length || cooling(a) || busy()" (click)="remind(a)">
                    <app-icon [name]="reminded() === a._id ? 'check' : 'bell'" [size]="16" /> {{ (cooling(a) ? 'news.remindWait' : 'news.remind') | t }}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost" [disabled]="busy()" (click)="remove(a)"><app-icon name="trash" [size]="16" /> {{ 'news.delete' | t }}</button>
                </div>
              } @else {
                <div class="skeleton h-16"></div>
              }
            </div>
          }
        </article>
      } @empty {
        @if (list()) { <p class="card card-pad text-center text-sm muted">{{ 'news.noneSent' | t }}</p> }
        @else { <div class="skeleton h-16"></div> }
      }
    </div>

    @if (composing()) {
      <div class="sheet-backdrop" appSheet (dismiss)="composing.set(false)" (click)="composing.set(false)">
        <form class="sheet" (click)="$event.stopPropagation()" (ngSubmit)="send()">
          <div class="sheet-handle"></div>
          <h2 class="mb-3 text-lg font-black">{{ 'news.composeTitle' | t }}</h2>
          <label class="field" [attr.data-error]="'field.required' | t"><span>{{ 'news.titleLabel' | t }}</span>
            <input class="input" name="title" [ngModel]="title()" (ngModelChange)="title.set($event)" maxlength="80" required [placeholder]="'news.titleHint' | t" />
          </label>
          <label class="field" [attr.data-error]="'field.required' | t"><span>{{ 'news.bodyLabel' | t }}</span>
            <textarea class="input" name="body" rows="5" [ngModel]="body()" (ngModelChange)="body.set($event)" maxlength="1500" required [placeholder]="'news.bodyHint' | t"></textarea>
          </label>
          <button type="button" class="btn btn-sm btn-ghost mb-2" (click)="showAr.set(!showAr())">{{ showAr() ? '−' : '+' }} {{ 'news.arToggle' | t }}</button>
          @if (showAr()) {
            <div class="rise">
              <label class="field"><span>{{ 'news.titleArLabel' | t }}</span>
                <input class="input" name="titleAr" dir="rtl" [ngModel]="titleAr()" (ngModelChange)="titleAr.set($event)" maxlength="80" /></label>
              <label class="field"><span>{{ 'news.bodyArLabel' | t }}</span>
                <textarea class="input" name="bodyAr" dir="rtl" rows="4" [ngModel]="bodyAr()" (ngModelChange)="bodyAr.set($event)" maxlength="1500"></textarea></label>
            </div>
          }
          <label class="mb-2 flex items-start gap-3">
            <input type="checkbox" name="push" [ngModel]="push()" (ngModelChange)="push.set($event)" class="mt-0.5 h-5 w-5 shrink-0 accent-emerald-500" />
            <span><span class="block text-sm font-semibold">🔔 {{ 'news.push' | t }}</span><span class="hint !mt-0.5 block">{{ 'news.pushHint' | t }}</span></span>
          </label>
          <label class="mb-3 flex items-start gap-3">
            <input type="checkbox" name="email" [ngModel]="email()" (ngModelChange)="email.set($event)" class="mt-0.5 h-5 w-5 shrink-0 accent-emerald-500" />
            <span class="text-sm font-semibold">✉️ {{ 'news.email' | t }}</span>
          </label>
          <div class="eyebrow mb-1.5">{{ 'news.preview' | t }}</div>
          <app-announcement-card [item]="preview()" />
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button type="button" class="btn btn-ghost" (click)="composing.set(false)">{{ 'app.cancel' | t }}</button>
            <button class="btn btn-primary" [disabled]="busy() || title().trim().length < 2 || body().trim().length < 2">{{ (busy() ? 'news.sending' : 'news.send') | t }}</button>
          </div>
        </form>
      </div>
    }`
})
export class AnnounceAdminComponent implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);

  list = signal<OrganizerAnnouncement[] | null>(null);
  /** Flips on a moment after the list arrives, so the rings fill instead of appearing full. */
  private grown = signal(false);
  openId = signal<string | null>(null);
  detail = signal<AnnouncementSeen | null>(null);
  /** People who just saw it while this was open: they pulse for a moment. */
  fresh = signal(new Set<string>());
  reminded = signal<string | null>(null);
  busy = signal(false);

  composing = signal(false);
  showAr = signal(false);
  title = signal('');
  body = signal('');
  titleAr = signal('');
  bodyAr = signal('');
  push = signal(true);
  email = signal(false);
  preview = computed(() => ({
    title: this.title().trim() || '…', body: this.body().trim() || '…', titleAr: this.titleAr().trim(), bodyAr: this.bodyAr().trim(), createdAt: new Date().toISOString()
  }));

  constructor() {
    // Someone saw it, or you sent one: the rings and the open list update by themselves.
    inject(LiveService).on(['announcements'], () => { this.load(); const id = this.openId(); if (id) this.loadDetail(id, true); });
  }

  ngOnInit() { this.load(); }

  first = (name: string) => name.split(' ')[0];
  ring = (a: OrganizerAnnouncement) => (this.grown() && a.total ? Math.min(1, a.seenCount / a.total) : 0);
  cooling = (a: OrganizerAnnouncement) => !!a.lastRemindedAt && Date.now() - new Date(a.lastRemindedAt).getTime() < REMIND_GAP;

  async load() {
    try {
      this.list.set(await this.api.organizerAnnouncements());
      requestAnimationFrame(() => setTimeout(() => this.grown.set(true), 60));
    } catch (err) { if (!this.list()) this.ui.error(err); }
  }

  toggle(a: OrganizerAnnouncement) {
    if (this.openId() === a._id) { this.openId.set(null); return; }
    this.openId.set(a._id);
    this.detail.set(null);
    this.loadDetail(a._id, false);
  }

  private async loadDetail(id: string, live: boolean) {
    try {
      const d = await this.api.announcementSeen(id);
      if (this.openId() !== id) return;
      if (live && this.detail()) {
        const before = new Set(this.detail()!.seen.map(p => p._id));
        const added = d.seen.filter(p => !before.has(p._id)).map(p => p._id);
        if (added.length) {
          this.fresh.set(new Set(added));
          setTimeout(() => this.fresh.set(new Set()), 2600);
          this.ui.haptic(8);
        }
      }
      this.detail.set(d);
    } catch (err) { this.ui.error(err); }
  }

  openCompose() {
    this.title.set(''); this.body.set(''); this.titleAr.set(''); this.bodyAr.set('');
    this.showAr.set(false); this.push.set(true); this.email.set(false);
    this.composing.set(true);
  }

  async send() {
    const titleAr = this.titleAr().trim(), bodyAr = this.bodyAr().trim();
    if (!!titleAr !== !!bodyAr) { this.ui.toast(this.i18n.t('news.both'), 'error'); this.showAr.set(true); return; }
    this.busy.set(true);
    try {
      const r = await this.api.createAnnouncement({ title: this.title().trim(), body: this.body().trim(), titleAr, bodyAr, push: this.push(), email: this.email() });
      this.composing.set(false);
      this.ui.haptic([10, 40, 10]);
      this.ui.toast(this.i18n.t(r.pushed ? 'news.sentPush' : 'news.sent'));
      await this.load();
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  async remind(a: OrganizerAnnouncement) {
    this.busy.set(true);
    try {
      const r = await this.api.remindAnnouncement(a._id);
      this.list.update(l => (l ?? []).map(x => (x._id === a._id ? { ...x, lastRemindedAt: r.lastRemindedAt } : x)));
      this.reminded.set(a._id);
      setTimeout(() => this.reminded.set(null), 2200);
      this.ui.haptic([8, 30, 8]);
      this.ui.toast(this.i18n.t('news.reminded', { n: r.recipients }));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  async remove(a: OrganizerAnnouncement) {
    const ok = await this.ui.confirm({ title: this.i18n.t('news.deleteTitle'), body: this.i18n.t('news.deleteBody'), confirm: this.i18n.t('news.delete'), danger: true });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.api.deleteAnnouncement(a._id);
      this.list.update(l => (l ?? []).filter(x => x._id !== a._id));
      this.openId.set(null);
      this.ui.toast(this.i18n.t('news.deleted'));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }
}
