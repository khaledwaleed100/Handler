import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Very faint football things drifting behind every screen, sign-in too (placed once, in the app shell):
 * a ball, a goal net, the referee's whistle and cards, a boot and a cone.
 * Three soft lights drift behind them too (two in the CSS corners, one along the bottom): gold in
 * light mode, emerald in dark mode, tinting the glass cards and the tab bar.
 * Only transforms move, so it costs the phone almost nothing; with "reduce motion" on, it stands still.
 */
@Component({
  selector: 'app-backdrop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'backdrop', 'aria-hidden': 'true' },
  template: `
    <span class="bd-glow"></span>
    <svg class="bd-ball bd-a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1"><circle cx="12" cy="12" r="9" /><path d="M12 7.500l3.200 2.300-1.200 3.700h-4l-1.200-3.700z" /></svg>
    <!-- Goal with its net -->
    <svg class="bd-item bd-b" viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 30V4h42v26" /><path stroke-width=".7" d="M3 11h42M3 18h42M3 25h42M10 4v26M17 4v26M24 4v26M31 4v26M38 4v26" /></svg>
    <!-- Referee's whistle -->
    <svg class="bd-item bd-c" viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="21" cy="14" r="8" /><circle cx="21" cy="14" r="2.500" /><path d="M13 11 2 7v7l11.200 1M19 6l-1-4" /></svg>
    <!-- Yellow and red cards -->
    <svg class="bd-item bd-d" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="4" y="6" width="12" height="17" rx="2" transform="rotate(-12 10 14)" /><rect x="13" y="5" width="12" height="17" rx="2" transform="rotate(10 19 13)" /></svg>
    <!-- Boot -->
    <svg class="bd-item bd-e" viewBox="0 0 32 22" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 3h8l3 6 11 3c3 1 4 2.500 4 5H4z" /><path d="M7 17v3M13 17v3M19 17v3M25 17v3" /></svg>
    <!-- Cone -->
    <svg class="bd-item bd-f" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M10 4h4l4 15H6zM8.700 10h6.600M7.400 15h9.200M3 20h18" /></svg>`
})
export class BackdropComponent {}
