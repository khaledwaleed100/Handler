import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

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
    <div class="avatar" [class.avatar-fill]="fill()" [style.width.rem]="fill() ? null : size()" [style.height.rem]="fill() ? null : size()"
         [style.font-size.rem]="fill() ? null : size() * 0.4" [style.background]="photo() ? null : color()">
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
  /** The last photo address that failed to load (never leave a broken-image mark). */
  broken = signal('');
  photo = computed(() => (this.url() && this.url() !== this.broken() ? this.url()! : null));
  /** Same person, same colour, every time. */
  color = computed(() => avatarColor(this.name()));
  initials = computed(() => initialsOf(this.name()));
}
