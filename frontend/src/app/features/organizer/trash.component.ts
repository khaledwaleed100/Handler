import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { TrashItem } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * Organizer: matches deleted in the last two days, with a button to put each one back.
 * The server clears the bin by itself after two days.
 */
@Component({
  selector: 'app-trash',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IconComponent],
  template: `
    <div class="card">
      @for (t of items(); track t._id) {
        <div class="row-link">
          <span class="min-w-0 flex-1">
            <span class="block truncate font-semibold">{{ t.label }}</span>
            <span class="block text-xs muted">
              @if (t.at) { {{ i18n.date(t.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }} · }
              {{ 'org.deletedAgo' | t: { when: i18n.date(t.deletedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) } }}
            </span>
          </span>
          <button type="button" class="btn btn-sm btn-soft" [disabled]="busy()" (click)="restore(t)">
            <app-icon name="refresh" [size]="16" /> {{ 'org.restore' | t }}
          </button>
        </div>
      } @empty {
        <p class="card-pad text-center text-sm muted">{{ (items() === null ? 'app.loading' : 'org.trashEmpty') | t }}</p>
      }
    </div>
    <p class="hint">{{ 'org.trashHint' | t }}</p>`
})
export class TrashComponent implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);

  items = signal<TrashItem[] | null>(null);
  busy = signal(false);

  async ngOnInit() {
    try { this.items.set(await this.api.trash()); } catch (err) { this.items.set([]); this.ui.error(err); }
  }

  async restore(t: TrashItem) {
    const ok = await this.ui.confirm({ title: this.i18n.t('org.restoreTitle'), body: this.i18n.t('org.restoreBody'), confirm: this.i18n.t('org.restore') });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.api.restoreTrash(t._id);
      this.items.update(l => (l ?? []).filter(x => x._id !== t._id));
      this.ui.toast(this.i18n.t('org.restored'));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }
}
