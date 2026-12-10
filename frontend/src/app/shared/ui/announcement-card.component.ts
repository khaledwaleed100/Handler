import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { AnnouncementContent } from '../../core/models';
import { IconComponent } from './icon.component';

/**
 * One "What's new" message: a megaphone, the title and the text. It drops in with a spring, a light
 * sweeps across it once and the megaphone wiggles. Shown in the reader's language when the organizer
 * wrote both, otherwise whichever one exists. Whatever is placed inside the tags (buttons, notes)
 * goes under the text.
 */
@Component({
  selector: 'app-announcement-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TPipe],
  host: { class: 'block' },
  template: `
    <section class="news-card" [class.news-new]="isNew()">
      <span class="news-sheen" aria-hidden="true"></span>
      <div class="flex items-start gap-3">
        <span class="news-icon"><app-icon name="megaphone" [size]="22" /></span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="eyebrow">{{ 'news.title' | t }}</span>
            @if (isNew()) { <span class="status-chip live">{{ 'news.newChip' | t }}</span> }
          </div>
          <h2 class="news-title">{{ title() }}</h2>
        </div>
      </div>
      <p class="news-body">{{ body() }}</p>
      <div class="news-date">{{ i18n.date(item().createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }}</div>
      <ng-content />
    </section>`
})
export class AnnouncementCardComponent {
  i18n = inject(I18n);
  item = input.required<AnnouncementContent>();
  isNew = input(false);
  private arabic = computed(() => this.i18n.lang() === 'ar' && !!this.item().titleAr && !!this.item().bodyAr);
  title = computed(() => (this.arabic() ? this.item().titleAr : this.item().title));
  body = computed(() => (this.arabic() ? this.item().bodyAr : this.item().body));
}
