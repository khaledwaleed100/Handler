import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../../core/i18n/i18n.service';
import { IconComponent } from './icon.component';

/** The screens of your own profile: one icon each. */
export const ME_TILES = [
  { key: 'teamweek', icon: 'star', label: 'poll.team', colour: '#0f766e' },
  { key: 'progress', icon: 'flame', label: 'prog.title', colour: '#d9480f' },
  { key: 'medals', icon: 'trophy', label: 'me.medals', colour: '#a87708' },
  { key: 'punctuality', icon: 'clock', label: 'me.punctuality', colour: '#2563eb' },
  { key: 'prefs', icon: 'users', label: 'me.prefsTitle', colour: '#7c3aed' },
  { key: 'profile', icon: 'user', label: 'me.profile', colour: '#157f4c' },
  { key: 'avatar', icon: 'shirt', label: 'avatar.tile', colour: '#be185d' },
  { key: 'settings', icon: 'settings', label: 'me.settings', colour: '#475569' },
  { key: 'account', icon: 'lock', label: 'me.account', colour: '#b4233a' }
];

/** Shown on "Me" and on your own player page, so they're there whichever way you got to your card. */
@Component({
  selector: 'app-me-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [RouterLink, TPipe, IconComponent],
  template: `
    <nav class="me-grid stagger" [attr.aria-label]="'me.title' | t">
      @for (tile of tiles; track tile.key) {
        <a class="me-tile" [routerLink]="tile.key === 'progress' ? '/me/progress' : '/me'" [queryParams]="tile.key === 'progress' ? {} : { tab: tile.key }">
          <span class="me-icon" [style.background]="tile.colour">
            <app-icon [name]="tile.icon" [size]="28" />
            <!-- Team of the Week changes during the week: a small pulsing dot says it's live. -->
            @if (tile.key === 'teamweek') { <span class="live-dot me-live" aria-hidden="true"></span> }
          </span>
          <span class="me-label">{{ tile.label | t }}</span>
        </a>
      }
    </nav>`
})
export class MeTilesComponent {
  readonly tiles = ME_TILES;
}
