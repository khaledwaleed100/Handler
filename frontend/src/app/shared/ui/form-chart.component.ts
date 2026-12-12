import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { rating10 } from '../../core/rating.pipe';

export interface TrendPoint { matchId: string; kickoff: string; score: number }

/** Match ratings over the last matches, oldest first, as one line with each value written on it. */
@Component({
  selector: 'app-form-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe],
  template: `
    @if (points().length >= 2) {
      <h2 class="section-title">{{ 'form.title' | t }}</h2>
      <figure class="card card-pad" dir="ltr">
        <svg class="block w-full" [attr.viewBox]="'0 0 ' + width + ' 96'" role="img" [attr.aria-label]="summary()">
          <polyline [attr.points]="line()" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
          @for (d of dots(); track d.id) {
            <circle [attr.cx]="d.x" [attr.cy]="d.y" r="4" fill="var(--primary)" stroke="var(--bg-elev)" stroke-width="2" />
            <text [attr.x]="d.x" [attr.y]="d.y - 9" text-anchor="middle" font-size="10" font-weight="700" fill="var(--text)">{{ d.label }}</text>
          }
        </svg>
        <figcaption class="flex justify-between text-xs muted">
          <span>{{ day(points()[0].kickoff) }}</span><span>{{ day(points()[points().length - 1].kickoff) }}</span>
        </figcaption>
      </figure>
    }`
})
export class FormChartComponent {
  private i18n = inject(I18n);
  points = input<TrendPoint[]>([]);
  readonly width = 320;

  /** Drawn between the lowest and highest rating, with at least 2.0 of room so small changes stay small. */
  dots = computed(() => {
    const p = this.points();
    const values = p.map(x => x.score);
    const mid = (Math.min(...values) + Math.max(...values)) / 2;
    const span = Math.max(20, Math.max(...values) - Math.min(...values));
    return p.map((x, i) => ({
      id: x.matchId,
      x: 16 + (i * (this.width - 32)) / Math.max(1, p.length - 1),
      y: 54 - ((x.score - mid) / span) * 62,
      label: rating10(x.score)
    }));
  });
  line = computed(() => this.dots().map(d => `${d.x},${d.y}`).join(' '));
  summary = computed(() => this.points().map(x => `${this.day(x.kickoff)} ${rating10(x.score)}`).join(', '));
  day = (iso: string) => this.i18n.date(iso, { day: 'numeric', month: 'short' });
}
