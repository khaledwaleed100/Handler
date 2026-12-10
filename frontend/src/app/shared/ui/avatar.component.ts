import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { PhotoViewerService } from './photo-viewer.service';

/** A person's colour (the same every time), for when there's no photo. */
export const avatarColor = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 70% 52%), hsl(${(h + 40) % 360} 70% 38%))`;
};
/** Up to two initials ("Omar Hany" → "OH"). */
export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- fill: as big as the box it's in (any screen); otherwise a fixed size in rem. -->
    <div #av class="avatar" [class.avatar-fill]="fill()" [class.avatar-zoom]="canZoom()" [style.width.rem]="fill() ? null : size()" [style.height.rem]="fill() ? null : size()"
         [style.font-size.rem]="fill() ? null : size() * 0.4" [style.background]="photo() ? null : color()"
         [attr.role]="canZoom() ? 'button' : null" [attr.tabindex]="canZoom() ? 0 : null" [attr.aria-label]="canZoom() ? name() : null"
         (click)="open(av, $event)" (keydown.enter)="open(av, $event)">
      @if (photo(); as src) {
        <img [src]="src" [alt]="name()" loading="lazy" decoding="async" (error)="broken.set(src)" />
      } @else {
        <span class="avatar-initials">{{ initials() }}</span>
      }
    </div>`
})
export class AvatarComponent {
  url = input<string | null | undefined>(null);
  name = input('');
  size = input(2.75);
  /** Fill the parent's width (a square), for layouts measured in proportions rather than fixed sizes. */
  fill = input(false);
  /** Press the photo to see it big (profile photos). Off elsewhere, where the avatar sits inside a link or a row. */
  zoom = input(false);
  private viewer = inject(PhotoViewerService);
  canZoom = computed(() => this.zoom() && !!this.photo());
  open(el: HTMLElement, e: Event) {
    if (!this.canZoom()) return;
    e.stopPropagation();
    this.viewer.show({ url: this.photo(), name: this.name(), source: el });
  }
  /** The last photo address that failed to load (never leave a broken-image mark). */
  broken = signal('');
  photo = computed(() => (this.url() && this.url() !== this.broken() ? this.url()! : null));
  /** Same person, same colour, every time. */
  color = computed(() => avatarColor(this.name()));
  initials = computed(() => initialsOf(this.name()));
}
