import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';

/**
 * Time on the 12-hour clock on every phone (the built-in time field follows the phone's own setting).
 * Takes and gives "HH:MM" in 24-hour form, which is what the app stores.
 */
@Component({
  selector: 'app-time-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex gap-1.5" dir="ltr">
      <select class="input !px-2 num" aria-label="Hour" (change)="set('h', $any($event.target).value)">
        @for (h of hours; track h) { <option [value]="h" [selected]="h === parts().h">{{ h }}</option> }
      </select>
      <select class="input !px-2 num" aria-label="Minutes" (change)="set('m', $any($event.target).value)">
        @for (m of minutes(); track m) { <option [value]="m" [selected]="m === parts().m">{{ two(m) }}</option> }
      </select>
      <select class="input !px-2" aria-label="AM or PM" (change)="set('pm', $any($event.target).value)">
        <option value="0" [selected]="!parts().pm">{{ period(false) }}</option>
        <option value="1" [selected]="!!parts().pm">{{ period(true) }}</option>
      </select>
    </div>`
})
export class TimePickerComponent {
  private i18n = inject(I18n);
  /** A model: it holds the new time at once, so two quick changes can't overwrite each other. */
  value = model.required<string>();
  readonly hours = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  parts = computed(() => {
    const [h, m] = this.value().split(':').map(Number);
    return { h: h % 12 || 12, m: m || 0, pm: h >= 12 ? 1 : 0 };
  });
  /** Five-minute steps, plus the current value if it falls between them. */
  minutes = computed(() => [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), this.parts().m])].sort((a, b) => a - b));

  two = (n: number) => String(n).padStart(2, '0');
  period = (pm: boolean) => (this.i18n.lang() === 'ar' ? (pm ? 'م' : 'ص') : pm ? 'PM' : 'AM');

  set(part: 'h' | 'm' | 'pm', raw: string) {
    const next = { ...this.parts(), [part]: Number(raw) };
    this.value.set(`${this.two((next.h % 12) + (next.pm ? 12 : 0))}:${this.two(next.m)}`);
  }
}
