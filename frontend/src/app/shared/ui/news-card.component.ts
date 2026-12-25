import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Announcement } from '../../core/models';
import { LiveService } from '../../core/services/live.service';
import { AnnouncementCardComponent } from './announcement-card.component';
import { IconComponent } from './icon.component';
import { SeenWhenVisibleDirective } from './seen-when-visible.directive';

const KEY = 'news:dismissed';
const readDismissed = (): string[] => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
};

/**
 * The newest "What's new" on Home: one line, opened with a tap, until "Got it" is pressed (remembered
 * on this phone). Once it has been opened the organizer is told, so he can see who has read it.
 */
@Component({
  selector: 'app-news-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, TPipe, AnnouncementCardComponent, SeenWhenVisibleDirective],
  template: `
    @if (latest(); as a) {
      @if (!open()) {
        <button type="button" class="news-line" aria-expanded="false" (click)="open.set(true)">
          <app-icon name="megaphone" [size]="18" />
          <span class="min-w-0 flex-1 truncate">{{ title(a) }}</span>
          @if (!a.seen) { <span class="status-chip live">{{ 'news.newChip' | t }}</span> }
          <app-icon name="chevron" [size]="16" class="muted" />
        </button>
      } @else {
      <div class="news-wrap mt-3" [class.closing]="closing()">
        <div class="news-inner">
          <app-announcement-card [item]="a" [isNew]="!a.seen" (seenWhenVisible)="markSeen(a)">
            <p class="news-note">{{ 'news.readNote' | t }}</p>
            <div class="news-actions">
              <a routerLink="/news" class="news-link">{{ 'news.all' | t }} ›</a>
              <button type="button" class="btn btn-sm btn-primary" (click)="dismiss(a)">{{ 'news.gotIt' | t }}</button>
            </div>
          </app-announcement-card>
        </div>
      </div>
      }
    }`
})
export class NewsCardComponent {
  private api = inject(Api);
  private i18n = inject(I18n);
  items = signal<Announcement[]>([]);
  private dismissed = signal(readDismissed());
  closing = signal(false);
  open = signal(false);
  /** In the reader's language when the organizer wrote both. */
  title = (a: Announcement) => (this.i18n.lang() === 'ar' && a.titleAr && a.bodyAr ? a.titleAr : a.title);
  /** Only the newest one: if it was dismissed, nothing older comes back. */
  latest = computed(() => {
    const a = this.items()[0];
    return a && !this.dismissed().includes(a._id) ? a : null;
  });

  constructor() {
    this.load();
    inject(LiveService).on(['announcements'], () => this.load());
  }

  private async load() {
    try { this.items.set(await this.api.announcements()); } catch { /* offline: the card just isn't shown */ }
  }

  markSeen(a: Announcement) {
    if (a.seen) return;
    this.items.update(list => list.map(x => (x._id === a._id ? { ...x, seen: true } : x)));
    this.api.markAnnouncementSeen(a._id).catch(() => { /* tried again next visit */ });
  }

  /** Folds away smoothly, then is remembered as dismissed. */
  dismiss(a: Announcement) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.closing.set(true);
    setTimeout(() => {
      const next = [a._id, ...this.dismissed()].slice(0, 20);
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      this.dismissed.set(next);
      this.closing.set(false);
      this.open.set(false);
    }, still ? 0 : 450);
  }
}
