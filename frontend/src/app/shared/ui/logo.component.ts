import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

let nextId = 0;

/**
 * The Handler's logo. The halfway-line H, slanted forward: the bar of the H is the pitch's
 * centre circle, in gold. Three forms:
 *  - mono:  the monogram alone (headers, small places)
 *  - icon:  the monogram in a gold ring (app icon, favicon)
 *  - badge: the full club badge with the name around it (sign-in, splash, shared cards)
 */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', role: 'img', 'aria-label': 'The Handler' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" [attr.viewBox]="kind() === 'mono' ? '0 0 48 48' : '0 0 64 64'" aria-hidden="true">
      @if (kind() !== 'mono') {
        <circle cx="32" cy="32" r="30" fill="var(--logo-bg)" stroke="var(--gold)" stroke-width="2.5" />
      }
      @if (kind() === 'badge') {
        <circle cx="32" cy="32" r="22.5" fill="none" stroke="var(--gold)" stroke-opacity=".45" />
        <path [attr.id]="arc" d="M13 32a19 19 0 0 1 38 0" fill="none" />
        <text class="logo-type" font-size="7" letter-spacing="1.6" fill="var(--gold)"><textPath [attr.href]="'#' + arc" startOffset="50%" text-anchor="middle">THE HANDLER</textPath></text>
        <text class="logo-type" x="32" y="56.5" text-anchor="middle" font-size="5" letter-spacing="1" fill="var(--gold)">EST 2025</text>
      }
      <g [attr.transform]="place()">
        <g transform="skewX(-10) translate(4 0)">
          <rect x="8" y="7" width="8" height="34" rx="1" fill="var(--logo-ink)" />
          <rect x="32" y="7" width="8" height="34" rx="1" fill="var(--logo-ink)" />
          <rect x="16" y="21.5" width="16" height="5" fill="var(--logo-ink)" />
          <circle cx="24" cy="24" r="7.5" [attr.fill]="kind() === 'mono' ? 'var(--bg)' : 'var(--logo-bg)'" stroke="var(--gold)" stroke-width="3" />
          <circle cx="24" cy="24" r="1.8" fill="var(--gold)" />
        </g>
      </g>
    </svg>`
})
export class LogoComponent {
  kind = input<'mono' | 'icon' | 'badge'>('mono');
  /** Pixels. */
  size = input(32);
  readonly arc = `logo-arc-${++nextId}`;
  place = computed(() => (this.kind() === 'badge' ? 'translate(20.5 22.5) scale(.48)' : this.kind() === 'icon' ? 'translate(15 15) scale(.71)' : ''));
}
