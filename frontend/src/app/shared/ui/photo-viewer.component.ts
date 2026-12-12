import { RatingBoxComponent } from './rating-box.component';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, effect, inject, signal, untracked } from '@angular/core';
import { ATTRIBUTES } from '../../core/models';
import { Rating10Pipe } from '../../core/rating.pipe';
import { IconComponent } from './icon.component';
import { RouterLink } from '@angular/router';
import { SheetDirective } from '../../core/popup.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { avatarColor, initialsOf } from './avatar.component';
import { BadgesComponent } from './badges.component';
import { PhotoAction, PhotoView, PhotoViewerService } from './photo-viewer.service';

/**
 * A player's card: the photo grows out of the spot that was tapped (a profile photo, or a player on
 * the pitch), with their details under it, and shrinks back on close. The X, Back, tapping outside
 * and Esc all close it. Ratings show only when the viewer may see them.
 */
@Component({
  selector: 'app-photo-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RatingBoxComponent, SheetDirective, RouterLink, TPipe, BadgesComponent, IconComponent, Rating10Pipe],
  template: `
    @if (viewer.shown(); as v) {
      <div class="photo-backdrop" [class.closing]="viewer.closing()" appSheet (dismiss)="viewer.close()" (click)="viewer.close()">
        <button type="button" class="photo-close" [attr.aria-label]="'app.close' | t" (click)="viewer.close()"><app-icon name="x" [size]="22" /></button>
        <div class="photo-card" [class.has-actions]="v.actions?.length" role="dialog" aria-modal="true" [attr.aria-label]="v.name" (click)="$event.stopPropagation()">
          <div class="photo-frame" [class.closing]="viewer.closing()" [style.background]="v.url ? '#0d1117' : color(v.name)">
            @if (v.url) { <img [src]="v.url" [alt]="v.name" decoding="async" /> } @else { <span class="photo-initials">{{ initials(v.name) }}</span> }
          </div>
          <div class="photo-info" [class.closing]="viewer.closing()">
            <h2 class="display text-3xl leading-tight">{{ v.name }}</h2>
            @if (v.actions?.length) {
              <div class="photo-actions">
                @for (a of v.actions; track a.label) {
                  <button type="button" class="btn btn-sm" [class.photo-link]="a.primary" [class.photo-toggle]="!a.primary" (click)="act(a)">{{ a.label }}</button>
                }
              </div>
            }
            @if (v.player; as p) {
              <div class="flex items-center justify-center gap-2">
                <app-rating [value]="p.overall" size="lg" />
                <span class="photo-chip">{{ ('pos.' + p.position) | t }}</span>
              </div>
              <div class="photo-stats">
                <div><b class="num">{{ p.stats.matches }}</b><small>{{ 'card.matches' | t }}</small></div>
                <div><b class="num">{{ p.stats.goals }}</b><small>{{ 'card.goals' | t }}</small></div>
                <div><b class="num">{{ p.stats.wins }}</b><small>{{ 'card.wins' | t }}</small></div>
              </div>
              @if (p.attrs) {
                <button type="button" class="btn btn-sm photo-toggle" [attr.aria-expanded]="details()" (click)="details.set(!details())">{{ (details() ? 'photo.hideSkills' : 'photo.skills') | t }}</button>
                @if (details()) {
                  <div class="photo-stats">
                    @for (a of attributes; track a) {
                      <div><b class="num">{{ p.attrs[a] | r10 }}</b><small>{{ ('attr.short_' + a) | t }}</small></div>
                    }
                  </div>
                }
              }
              @if (p.earned?.length) { <div class="flex justify-center"><app-badges [earned]="p.earned" /></div> }
              @if (!v.actions?.length) { <a class="btn btn-sm photo-link" [routerLink]="['/squad', p._id]" (click)="viewer.close()">{{ 'photo.profile' | t }} ›</a> }
            }
          </div>
        </div>
      </div>
    }`
})
export class PhotoViewerComponent {
  viewer = inject(PhotoViewerService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly color = avatarColor;
  readonly initials = initialsOf;
  readonly attributes = ATTRIBUTES;
  /** The six skills, shown on request. */
  details = signal(false);

  constructor() {
    // Once the photo is on screen, work out where it started and play the grow.
    effect(() => {
      const v = this.viewer.shown();
      if (v) untracked(() => { this.details.set(false); requestAnimationFrame(() => this.place(v)); });
    });
  }

  act(action: PhotoAction) {
    this.viewer.close();
    action.run();
  }

  @HostListener('document:keydown.escape')
  onEscape() { this.viewer.close(); }

  private place(v: PhotoView) {
    const frame = this.host.nativeElement.querySelector<HTMLElement>('.photo-frame');
    if (!frame) return;
    const to = frame.getBoundingClientRect();
    const from = v.from;
    // From the pressed spot: its centre, and how much smaller it was. With no spot, a gentle rise.
    const dx = from ? from.left + from.width / 2 - (to.left + to.width / 2) : 0;
    const dy = from ? from.top + from.height / 2 - (to.top + to.height / 2) : 28;
    const s = from ? from.width / to.width : 0.86;
    frame.style.setProperty('--dx', dx + 'px');
    frame.style.setProperty('--dy', dy + 'px');
    frame.style.setProperty('--s', String(s));
    frame.classList.remove('open');
    void frame.offsetWidth; // restart the animation if another photo replaced this one
    frame.classList.add('open');
  }
}
