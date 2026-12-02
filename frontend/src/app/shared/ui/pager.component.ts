import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { IconComponent } from './icon.component';

/** Page numbers under a list: ‹ 1 … 4 5 6 … 12 ›. Nothing is shown when everything fits on one page. */
@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IconComponent],
  host: { class: 'block no-print' },
  template: `
    @if (pages() > 1) {
      <nav class="flex items-center justify-center gap-1 py-3" [attr.aria-label]="'pager.label' | t">
        <button type="button" class="pager-btn" [disabled]="page() <= 1" (click)="go.emit(page() - 1)" [attr.aria-label]="'pager.prev' | t"><app-icon name="back" [size]="18" /></button>
        @for (n of shown(); track $index) {
          @if (n) {
            <button type="button" class="pager-btn num" [class.on]="n === page()" [attr.aria-current]="n === page() ? 'page' : null"
                    [attr.aria-label]="'pager.page' | t: { n }" (click)="go.emit(n)">{{ i18n.number(n) }}</button>
          } @else { <span class="px-0.5 muted">…</span> }
        }
        <button type="button" class="pager-btn" [disabled]="page() >= pages()" (click)="go.emit(page() + 1)" [attr.aria-label]="'pager.next' | t"><app-icon name="chevron" [size]="18" /></button>
      </nav>
    }`
})
export class PagerComponent {
  i18n = inject(I18n);
  page = input.required<number>();
  pages = input.required<number>();
  go = output<number>();

  /** First, last and the pages around this one; 0 stands for "…". */
  shown = computed(() => {
    const last = this.pages();
    const keep = [...new Set([1, this.page() - 1, this.page(), this.page() + 1, last])].filter(n => n >= 1 && n <= last).sort((a, b) => a - b);
    return keep.flatMap((n, i) => (i && n - keep[i - 1] > 1 ? (n - keep[i - 1] === 2 ? [n - 1, n] : [0, n]) : [n]));
  });
}
