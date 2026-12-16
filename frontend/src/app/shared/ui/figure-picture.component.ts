import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { AvatarRender, PictureMode } from '../../core/avatar/avatar-render.service';
import { Figure, Kit, figureKit } from '../../core/avatar/figure-options';

/**
 * A player's 3D avatar as a picture. Until the picture is ready (or if 3D isn't available) it shows
 * whatever is placed inside it, such as the photo or the initials, so nothing ever looks empty.
 *   <app-figure-picture [figure]="f" [kit]="kit">  <app-avatar …/>  </app-figure-picture>
 */
@Component({
  selector: 'app-figure-picture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'figure-pic' },
  template: `@if (src(); as s) { <img class="figure-img" [src]="s" [alt]="alt()" draggable="false" /> } @else { <ng-content /> }`
})
export class FigurePictureComponent {
  private render = inject(AvatarRender);
  figure = input.required<Figure>();
  /** The kit to wear; by default the player's own shirt. */
  kit = input<Kit | null>(null);
  mode = input<PictureMode>('bust');
  /** The size it is shown at, in CSS pixels (the picture is drawn for sharp screens). */
  px = input(96);
  alt = input('');
  src = signal<string | null>(null);

  constructor() {
    effect(onCleanup => {
      const f = this.figure(), k = this.kit() ?? figureKit(f), m = this.mode(), px = this.px();
      let live = true;
      onCleanup(() => { live = false; });
      untracked(() => { void this.render.picture(f, k, m, px).then(url => { if (live && url) this.src.set(url); }); });
    });
  }
}
