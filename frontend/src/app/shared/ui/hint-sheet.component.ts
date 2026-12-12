import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { SheetDirective } from '../../core/popup.service';
import { BadgeKey } from '../../core/models';
import { IconComponent } from './icon.component';
import { MedalCrestComponent } from './medal-crest.component';

/** What a tapped badge shows: its medal, name and how it's earned (already translated). */
export interface Hint {
  icon: string;
  /** A badge: shown as its football crest in place of the round icon. */
  crest?: BadgeKey;
  /** Tier: 0 not earned yet, 1 bronze to 6 legend; 'live' for the green streak chips. */
  medal: number | 'live';
  title: string;
  /** e.g. "Silver · 12" or "Not yet". */
  sub?: string;
  /** Small heading over the text, e.g. "How to earn it". */
  label?: string;
  text: string;
}

/** One small pop-up for the whole app, so badges anywhere can explain themselves when tapped. */
@Injectable({ providedIn: 'root' })
export class HintService {
  readonly shown = signal<Hint | null>(null);
  show(h: Hint) { this.shown.set(h); }
  close() { this.shown.set(null); }
}

@Component({
  selector: 'app-hint-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SheetDirective, IconComponent, MedalCrestComponent],
  template: `
    @if (hints.shown(); as h) {
      <div class="sheet-backdrop" appSheet (dismiss)="hints.close()" (click)="hints.close()">
        <div class="sheet text-center" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>
          @if (h.crest) {
            <app-medal-crest [key]="h.crest" [tier]="h.medal === 'live' ? 0 : h.medal" [size]="7.5" [arrive]="true" />
          } @else {
            <span class="medal medal-xl pop" [class]="'medal medal-xl ' + (h.medal === 'live' ? 'm-live' : 'm' + h.medal)"><app-icon [name]="h.icon" [size]="30" /></span>
          }
          <h2 class="mt-3 text-xl font-black">{{ h.title }}</h2>
          @if (h.sub) { <div class="mt-0.5 text-sm font-bold muted">{{ h.sub }}</div> }
          <div class="sunk mx-auto mt-4 max-w-xs p-3">
            @if (h.label) { <div class="eyebrow mb-1">{{ h.label }}</div> }
            <p class="text-sm">{{ h.text }}</p>
          </div>
        </div>
      </div>
    }`
})
export class HintSheetComponent {
  hints = inject(HintService);
}
