import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { InboxItem } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { Ui } from '../../core/ui.service';
import { IconComponent } from './icon.component';

/** The bell: a dot while there's something new, and the history of everything the app has told you. */
@Component({
  selector: 'app-inbox-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, IconComponent],
  template: `
    <button type="button" class="icon-btn relative" [attr.aria-label]="'inbox.title' | t" (click)="show()">
      <app-icon name="bell" />
      @if (unread()) { <span class="inbox-dot" aria-hidden="true"></span> }
    </button>
    @if (open()) {
      <div class="sheet-backdrop" appSheet (dismiss)="open.set(false)" (click)="open.set(false)">
        <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="'inbox.title' | t" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-black">{{ 'inbox.title' | t }}</h2>
            <button type="button" class="icon-btn" [attr.aria-label]="'app.close' | t" (click)="open.set(false)"><app-icon name="x" /></button>
          </div>
          <div class="mt-2 flex flex-col">
            @for (n of items(); track n._id) {
              <button type="button" class="row-link w-full !items-start text-start" [class.divider]="!$first" (click)="follow(n)">
                <span class="mt-1.5 h-2 w-2 shrink-0 rounded-full" [style.background]="n.read ? 'transparent' : 'var(--primary)'"></span>
                <span class="min-w-0 flex-1">
                  <span class="block font-bold">{{ n.title }}</span>
                  <span class="block text-sm muted">{{ n.body }}</span>
                  <span class="block text-xs muted">{{ i18n.date(n.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }}</span>
                </span>
              </button>
            } @empty {
              <p class="py-6 text-center text-sm muted">{{ 'inbox.empty' | t }}</p>
            }
          </div>
        </div>
      </div>
    }`
})
export class InboxBellComponent implements OnInit {
  private api = inject(Api);
  private router = inject(Router);
  private ui = inject(Ui);
  i18n = inject(I18n);
  items = signal<InboxItem[]>([]);
  unread = signal(0);
  open = signal(false);

  ngOnInit() { this.load().catch(() => {}); }

  private async load() {
    const inbox = await this.api.inbox();
    this.items.set(inbox.items);
    this.unread.set(inbox.unread);
  }

  async show() {
    this.open.set(true);
    try {
      await this.load();
      // Marked read on the server; the dots in the list stay until it's next opened.
      if (this.unread()) { await this.api.inboxRead(); this.unread.set(0); }
    } catch (err) { this.ui.error(err); }
  }

  follow(n: InboxItem) {
    this.open.set(false);
    // Only ever a screen of this app.
    if (n.url.startsWith('/') && !n.url.startsWith('//')) setTimeout(() => this.router.navigateByUrl(n.url), 0);
  }
}
