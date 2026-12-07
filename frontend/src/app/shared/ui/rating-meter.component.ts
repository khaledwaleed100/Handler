import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TPipe } from '../../core/i18n/i18n.service';

/** Below average, average, above average (stored as 2, 3 and 4). */
const CHOICES = [2, 3, 4] as const;

/**
 * Below / Average / Above as one dark pill with a glowing thumb that springs to your pick.
 * The thumb turns red, amber or green, its arrow pops, and a streak of light sweeps across it.
 * Before anything is picked the thumb is hidden, so an empty answer is easy to spot.
 */
@Component({
  selector: 'app-rating-meter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe],
  host: { class: 'meter', role: 'radiogroup', '[class.picked]': 'index() >= 0', '[attr.data-tone]': 'value() ?? null', dir: 'ltr' },
  template: `
    <!-- The thumb sits under the labels and slides to the picked one. -->
    <span class="meter-thumb" [style.--i]="index() < 0 ? 1 : index()" [class.flash-a]="flashes() % 2 === 1" [class.flash-b]="flashes() > 0 && flashes() % 2 === 0"></span>
    @for (n of choices; track n; let i = $index) {
      <button type="button" role="radio" class="meter-opt" [class.on]="value() === n" [attr.aria-checked]="value() === n"
              (click)="choose(n)">
        <span class="meter-icon" aria-hidden="true">
          @switch (n) {
            @case (2) { <svg viewBox="0 0 12 12"><path d="M2 4l4 4 4-4" /></svg> }
            @case (3) { <svg viewBox="0 0 12 12"><path d="M2.5 6h7" /></svg> }
            @case (4) { <svg viewBox="0 0 12 12"><path d="M2 8l4-4 4 4" /></svg> }
          }
        </span>
        <span class="meter-label">{{ ('rate.scale.' + n) | t }}</span>
      </button>
    }`
})
export class RatingMeterComponent {
  value = input<number | undefined>();
  pick = output<number>();

  readonly choices = CHOICES;
  index = computed(() => CHOICES.indexOf(this.value() as 2 | 3 | 4));
  /** Counts picks, so the light sweep restarts every time (it alternates between two copies of the animation). */
  flashes = signal(0);

  choose(n: number) {
    if (n !== this.value()) {
      this.flashes.update(f => f + 1);
      navigator.vibrate?.(8);
    }
    this.pick.emit(n);
  }
}
