import { ChangeDetectionStrategy, Component, ElementRef, HostListener, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SheetDirective } from '../../core/popup.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { avatarColor, initialsOf } from './avatar.component';
import { BadgesComponent } from './badges.component';
import { CharacterComponent } from './character.component';
import { PhotoView, PhotoViewerService } from './photo-viewer.service';

/**
 * The big photo. It grows out of the exact spot that was pressed (a profile photo, or a player
 * held on the pitch), with the player's details under it, and shrinks back on close.
 * Back, tapping outside and Esc all close it. Only the public card is shown: no numbers.
 */
@Component({
  selector: 'app-photo-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SheetDirective, RouterLink, TPipe, CharacterComponent, BadgesComponent],
  template: `
    @if (viewer.shown(); as v) {
      <div class="photo-backdrop" [class.closing]="viewer.closing()" appSheet (dismiss)="viewer.close()" (click)="viewer.close()">
        <div class="photo-card" role="dialog" aria-modal="true" [attr.aria-label]="v.name" (click)="$event.stopPropagation()">
          <div class="photo-frame" [class.closing]="viewer.closing()" [style.background]="v.url ? '#0d1117' : color(v.name)">
            @if (v.url) { <img [src]="v.url" [alt]="v.name" decoding="async" /> } @else { <span class="photo-initials">{{ initials(v.name) }}</span> }
          </div>
          <div class="photo-info" [class.closing]="viewer.closing()">
            <h2 class="display text-3xl leading-tight">{{ v.name }}</h2>
            @if (v.player; as p) {
              <div class="flex items-center justify-center gap-2">
                <app-character [style]="p.style" [size]="2.5" />
                <span class="photo-chip">{{ ('pos.' + p.position) | t }}</span>
                <span class="text-sm font-bold opacity-80">{{ ('style.' + p.style) | t }}</span>
              </div>
              <div class="photo-stats">
                <div><b class="num">{{ p.stats.matches }}</b><small>{{ 'card.matches' | t }}</small></div>
                <div><b class="num">{{ p.stats.goals }}</b><small>{{ 'card.goals' | t }}</small></div>
                <div><b class="num">{{ p.stats.wins }}</b><small>{{ 'card.wins' | t }}</small></div>
              </div>
              @if (p.earned?.length) { <div class="flex justify-center"><app-badges [earned]="p.earned" /></div> }
              <a class="btn btn-sm photo-link" [routerLink]="['/squad', p._id]" (click)="viewer.close()">{{ 'photo.profile' | t }} ›</a>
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

  constructor() {
    // Once the photo is on screen, work out where it started and play the grow.
    effect(() => {
      const v = this.viewer.shown();
      if (v) untracked(() => requestAnimationFrame(() => this.place(v)));
    });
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
