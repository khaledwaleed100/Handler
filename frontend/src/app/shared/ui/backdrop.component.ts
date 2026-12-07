import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CharacterComponent } from './character.component';

/**
 * Very faint footballs and crests drifting behind every signed-in screen (placed once, in the app shell).
 * Only transforms move, so it costs the phone almost nothing; with "reduce motion" on, it stands still.
 */
@Component({
  selector: 'app-backdrop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CharacterComponent],
  host: { class: 'backdrop', 'aria-hidden': 'true' },
  template: `
    <svg class="bd-ball bd-a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1"><circle cx="12" cy="12" r="9" /><path d="M12 7.5l3.2 2.3-1.2 3.7h-4l-1.2-3.7z" /></svg>
    <app-character class="bd-crest bd-b" [style]="'wall'" [size]="5" [tier]="9" />
    <svg class="bd-ball bd-c" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1"><circle cx="12" cy="12" r="9" /><path d="M12 7.5l3.2 2.3-1.2 3.7h-4l-1.2-3.7z" /></svg>
    <app-character class="bd-crest bd-d" [style]="'rocket'" [size]="4" [tier]="11" />
    <svg class="bd-ball bd-e" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1"><circle cx="12" cy="12" r="9" /><path d="M12 7.5l3.2 2.3-1.2 3.7h-4l-1.2-3.7z" /></svg>`
})
export class BackdropComponent {}
