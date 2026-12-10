import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../../core/i18n/i18n.service';
import { avatarColor, initialsOf } from './avatar.component';

/** One player in a team accordion. */
export interface AccordionPlayer {
  _id: string;
  name: string;
  avatarUrl: string | null;
  position: string;
  matches: number;
  goals: number;
}

/**
 * A team as side-by-side photo columns that share the card's width (so it fits any screen).
 * All start equal. Tap a column on a phone, or hover it on a computer, and it opens wide with the
 * player's name, position, matches and goals. Players without a photo show their initials.
 * Just before a picture of the card is shared, everything closes, so the picture shows all five.
 */
@Component({
  selector: 'app-team-accordion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe],
  template: `
    <div class="tacc" (mouseleave)="hoverOpen(null)">
      @for (p of players(); track p._id; let i = $index) {
        <!-- A div acting as a button: it holds a link, and a link can't sit inside a real button. -->
        <div role="button" tabindex="0" class="tacc-col" [class.open]="open() === p._id" [attr.aria-expanded]="open() === p._id"
             [attr.aria-label]="p.name" (click)="toggle(p._id)" (keydown.enter)="toggle(p._id)" (keydown.space)="$event.preventDefault(); toggle(p._id)"
             (mouseenter)="hoverOpen(p._id)">
          @if (photo(p); as src) {
            <img [src]="src" [alt]="" loading="lazy" decoding="async" (error)="broken.set([...broken(), src])" />
          } @else {
            <span class="tacc-initials" [style.background]="color(p.name)"><span>{{ initials(p.name) }}</span></span>
          }
          <span class="tacc-rank num">{{ i + 1 }}</span>
          <span class="tacc-info">
            <span class="line-clamp-2 break-words text-sm font-black leading-tight">{{ p.name }}</span>
            <span class="block text-[11px] font-bold opacity-85">{{ ('pos.short_' + p.position) | t }}</span>
            <span class="mt-1 flex gap-2 whitespace-nowrap text-[11px] font-bold num">
              <span>📅 {{ p.matches }}</span><span>⚽ {{ p.goals }}</span>
            </span>
            @if (link()) { <a class="tacc-link" [routerLink]="['/squad', p._id]" (click)="$event.stopPropagation()">{{ 'tacc.profile' | t }} ›</a> }
          </span>
        </div>
      }
    </div>`
})
export class TeamAccordionComponent {
  players = input.required<AccordionPlayer[]>();
  /** Show a link to each player's profile inside the open column. */
  link = input(true);

  open = signal<string | null>(null);
  broken = signal<string[]>([]);
  readonly color = avatarColor;
  readonly initials = initialsOf;
  /** Hover only on screens with a real mouse; phones open on tap. */
  private canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

  constructor() {
    const closeAll = () => this.open.set(null);
    document.addEventListener('card-capture', closeAll);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('card-capture', closeAll));
  }

  photo = (p: AccordionPlayer) => (p.avatarUrl && !this.broken().includes(p.avatarUrl) ? p.avatarUrl : null);
  toggle(id: string) {
    this.open.set(this.open() === id ? null : id);
  }
  hoverOpen(id: string | null) {
    if (this.canHover) this.open.set(id);
  }
}
