import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { ChoiceComponent } from './choice.component';

/**
 * Time on the 12-hour clock on every phone (the built-in time field follows the phone's own setting).
 * Takes and gives "HH:MM" in 24-hour form, which is what the app stores.
 */
@Component({
  selector: 'app-time-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoiceComponent, TPipe],
  template: `
    <div class="grid grid-cols-3 gap-1.5" dir="ltr">
      <app-choice class="num" [options]="hourOptions" [value]="'' + parts().h" [title]="'clock.hour' | t" [columns]="4" (picked)="set('h', $event)" />
      <app-choice class="num" [options]="minuteOptions()" [value]="'' + parts().m" [title]="'clock.minutes' | t" [columns]="4" (picked)="set('m', $event)" />
      <app-choice [options]="periodOptions()" [value]="'' + parts().pm" [title]="'clock.period' | t" [columns]="2" (picked)="set('pm', $event)" />
    </div>`
})
export class TimePickerComponent {
  private i18n = inject(I18n);
  /** A model: it holds the new time at once, so two quick changes can't overwrite each other. */
  value = model.required<string>();
  readonly hourOptions = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(h => ({ value: String(h), label: String(h) }));

  parts = computed(() => {
    const [h, m] = this.value().split(':').map(Number);
    return { h: h % 12 || 12, m: m || 0, pm: h >= 12 ? 1 : 0 };
  });
  /** Five-minute steps, plus the current value if it falls between them. */
  minutes = computed(() => [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), this.parts().m])].sort((a, b) => a - b));

  minuteOptions = computed(() => this.minutes().map(m => ({ value: String(m), label: this.two(m) })));
  periodOptions = computed(() => [{ value: '0', label: this.period(false) }, { value: '1', label: this.period(true) }]);

  two = (n: number) => String(n).padStart(2, '0');
  period = (pm: boolean) => (this.i18n.lang() === 'ar' ? (pm ? 'م' : 'ص') : pm ? 'PM' : 'AM');

  set(part: 'h' | 'm' | 'pm', raw: string) {
    const next = { ...this.parts(), [part]: Number(raw) };
    this.value.set(`${this.two((next.h % 12) + (next.pm ? 12 : 0))}:${this.two(next.m)}`);
  }
}
