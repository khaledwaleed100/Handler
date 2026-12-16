import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { Announcement } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { LiveService } from '../../core/services/live.service';
import { AnnouncementCardComponent } from '../../shared/ui/announcement-card.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PullToRefreshDirective } from '../../shared/ui/pull-to-refresh.directive';
import { SeenWhenVisibleDirective } from '../../shared/ui/seen-when-visible.directive';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

/** Every "What's new" so far, newest first. */
@Component({
  selector: 'app-news',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, IconComponent, AnnouncementCardComponent, SeenWhenVisibleDirective, SkeletonComponent, PullToRefreshDirective],
  template: `
    <div class="page" [pullToRefresh]="reload">
      <header class="page-head">
        <a routerLink="/home" class="icon-btn" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <h1 class="page-title">{{ 'news.title' | t }}</h1>
      </header>
      @if (items(); as list) {
        <div class="stagger flex flex-col gap-3">
          @for (a of list; track a._id) {
            <app-announcement-card [item]="a" [isNew]="!a.seen" (seenWhenVisible)="markSeen(a)" />
          } @empty {
            <p class="card card-pad text-center muted">{{ 'news.empty' | t }}</p>
          }
        </div>
        <p class="hint">{{ 'news.readNote' | t }}</p>
      } @else {
        <app-skeleton kind="rows" [count]="2" [failed]="failed()" (retry)="load()" />
      }
    </div>`
})
export class NewsPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  items = signal<Announcement[] | null>(null);
  failed = signal(false);
  readonly reload = () => this.load();

  constructor() { inject(LiveService).on(['announcements'], () => this.load()); }
  ngOnInit() { this.load(); }

  async load() {
    this.failed.set(false);
    try { this.items.set(await this.api.announcements()); } catch (err) { if (!this.items()) { this.ui.error(err); this.failed.set(true); } }
  }

  markSeen(a: Announcement) {
    if (a.seen) return;
    this.items.update(list => (list ?? []).map(x => (x._id === a._id ? { ...x, seen: true } : x)));
    this.api.markAnnouncementSeen(a._id).catch(() => { /* tried again next visit */ });
  }
}
