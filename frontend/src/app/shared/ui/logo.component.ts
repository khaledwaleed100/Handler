import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * The Handler's logo: a bold H, slanted forward like a sprint. Two forms:
 *  - mono:  the H alone (headers, small places)
 *  - badge: the H in a green circle with a gold ring (sign-in, app icon); `icon` is the same
 */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', role: 'img', 'aria-label': 'The Handler' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" [attr.viewBox]="kind() === 'mono' ? '0 0 48 48' : '0 0 64 64'" aria-hidden="true">
      @if (kind() !== 'mono') {
        <circle cx="32" cy="32" r="30" fill="#1f6a4b" stroke="var(--gold)" stroke-width="2.5" />
      }
      <g [attr.transform]="place()">
        <path transform="skewX(-10) translate(4 0)" d="M8 7h9v14h14V7h9v34h-9V27H17v14H8Z" [attr.fill]="kind() === 'mono' ? 'var(--logo-ink)' : '#f7f3e8'" />
      </g>
    </svg>`
})
export class LogoComponent {
  kind = input<'mono' | 'icon' | 'badge'>('mono');
  /** Pixels. */
  size = input(32);
  /** The H fills most of the circle. */
  place = computed(() => (this.kind() === 'mono' ? '' : 'translate(11 11) scale(.875)'));
}
