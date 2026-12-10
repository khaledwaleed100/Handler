import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { Announcement } from '../../core/models';
import { LiveService } from '../../core/services/live.service';
import { AnnouncementCardComponent } from './announcement-card.component';
import { SeenWhenVisibleDirective } from './seen-when-visible.directive';

const KEY = 'news:dismissed';
const readDismissed = (): string[] => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
};

/**
 * The newest "What's new" on top of Home, until "Got it" is pressed (remembered on this phone).
 * When it has been on screen the organizer is told, so he can see who has read it.
 */
@Component({
  selector: 'app-news-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, AnnouncementCardComponent, SeenWhenVisibleDirective],
  template: `
    @if (latest(); as a) {
      <div class="news-wrap" [class.closing]="closing()">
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
    }`
})
export class NewsCardComponent {
  private api = inject(Api);
  items = signal<Announcement[]>([]);
  private dismissed = signal(readDismissed());
  closing = signal(false);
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
    }, still ? 0 : 450);
  }
}
