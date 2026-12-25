import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { IconComponent } from './icon.component';

/**
 * The screens of your own profile. What you've earned and done are tiles (gold for awards, green for
 * the rest); what you set up yourself is a plain list under them.
 */
export const ME_TILES = [
  { key: 'teamweek', icon: 'star', label: 'poll.team', look: 'gold' },
  { key: 'medals', icon: 'trophy', label: 'me.medals', look: 'gold' },
  { key: 'progress', icon: 'flame', label: 'prog.title', look: 'green' },
  { key: 'punctuality', icon: 'clock', label: 'me.punctuality', look: 'green' },
  { key: 'avatar', icon: 'shirt', label: 'avatar.tile', look: 'row' },
  { key: 'profile', icon: 'user', label: 'me.profile', look: 'row' },
  { key: 'prefs', icon: 'users', label: 'me.prefsTitle', look: 'row' },
  { key: 'settings', icon: 'settings', label: 'me.settings', look: 'row' }
];

/** Shown on "Me" and on your own player page, so they're there whichever way you got to your card. */
@Component({
  selector: 'app-me-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [RouterLink, TPipe, IconComponent],
  template: `
    <nav [attr.aria-label]="'me.title' | t">
      <div class="me-grid stagger">
      @for (tile of tiles(); track tile.key) {
        <a class="me-tile" [routerLink]="tile.key === 'progress' ? '/me/progress' : '/me'" [queryParams]="tile.key === 'progress' ? {} : { tab: tile.key }">
          <span class="me-icon" [class.gold-tile]="tile.look === 'gold'">
            <app-icon [name]="tile.icon" [size]="28" />
            <!-- Team of the Week changes during the week: a small pulsing dot says it's live. -->
            @if (tile.key === 'teamweek') { <span class="live-dot me-live" aria-hidden="true"></span> }
          </span>
          <span class="me-label">{{ tile.label | t }}</span>
        </a>
      }
      </div>
      <div class="card mt-4">
        @for (row of rows; track row.key) {
          <a class="row-link" routerLink="/me" [queryParams]="{ tab: row.key }">
            <app-icon [name]="row.icon" class="me-row-icon" />
            <span class="min-w-0 flex-1 font-semibold">{{ row.label | t }}</span>
            <app-icon name="chevron" [size]="18" class="muted" />
          </a>
        }
      </div>
    </nav>`
})
export class MeTilesComponent {
  private auth = inject(AuthService);
  readonly rows = ME_TILES.filter(t => t.look === 'row');
  /** Team of the Week is picked by ratings, so it goes when ratings are off. */
  tiles = computed(() => ME_TILES.filter(t => t.look !== 'row').filter(t => t.key !== 'teamweek' || this.auth.ratingsOn()));
}
