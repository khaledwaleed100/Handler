import { ChangeDetectionStrategy, Component, Injectable, computed, inject, input, output, signal } from '@angular/core';
import { TPipe } from '../../core/i18n/i18n.service';
import { Sticker } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { StickerMarkComponent } from './sticker-mark.component';

/** One thing that can be picked. `avatar` (null for no photo) shows the person's picture beside it. */
export interface Choice { value: string; label: string; avatar?: string | null; person?: boolean; group?: string; note?: string }
export interface ChoiceRequest {
  title: string; options: Choice[]; value?: string; columns?: number; pick: (value: string) => void;
  /** A grid of faces under a large kudos sticker, grouped by `group`, in place of rows. */
  faces?: { emblem: Sticker; hint: string };
}

/** The app's own list to pick from, instead of the phone's dropdown: big rows in a sheet from below. */
@Injectable({ providedIn: 'root' })
export class ChoiceService {
  readonly shown = signal<ChoiceRequest | null>(null);
  show(request: ChoiceRequest) { this.shown.set(request); }
  close() { this.shown.set(null); }
}

/** Mounted once at the root, above any other sheet, so a list opened from a form isn't trapped inside it. */
@Component({
  selector: 'app-choice-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, AvatarComponent, IconComponent, StickerMarkComponent],
  template: `
    @if (choices.shown(); as r) {
      <div class="sheet-backdrop choice-backdrop" appSheet (dismiss)="choices.close()" (click)="choices.close()">
        <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="r.title" (click)="$event.stopPropagation()">
          @if (r.faces; as f) {
            <header class="faces-head">
              <button type="button" class="icon-btn faces-close" [attr.aria-label]="'app.close' | t" (click)="choices.close()"><app-icon name="x" /></button>
              <app-sticker class="faces-emblem" [name]="f.emblem" [size]="5.5" />
              <h2 class="display text-3xl">{{ r.title }}</h2>
              <p class="text-sm muted">{{ f.hint }}</p>
            </header>
            @for (g of groups(r); track g.name) {
              <h3 class="faces-group">{{ g.name }}</h3>
              <div class="faces">
                @for (o of g.options; track o.value) {
                  <button type="button" class="face" (click)="pick(r, o.value)">
                    <app-avatar [url]="o.avatar" [name]="o.label" [size]="3.5" />
                    <span class="face-name">{{ o.label }}</span>
                    @if (o.note) { <small>{{ o.note }}</small> }
                  </button>
                }
              </div>
            }
          } @else {
            <div class="mb-2 flex items-center justify-between gap-2">
              <h2 class="text-lg font-black">{{ r.title }}</h2>
              <button type="button" class="icon-btn" [attr.aria-label]="'app.close' | t" (click)="choices.close()"><app-icon name="x" /></button>
            </div>
            <div class="choice-list" role="listbox" [style.--columns]="r.columns || 1">
              @for (o of r.options; track o.value) {
                <button type="button" role="option" class="choice-row" [class.on]="o.value === r.value" [class.centred]="(r.columns || 1) > 1"
                        [attr.aria-selected]="o.value === r.value" (click)="pick(r, o.value)">
                  @if (o.person) { <app-avatar [url]="o.avatar" [name]="o.label" [size]="2.25" /> }
                  <span class="min-w-0 flex-1">{{ o.label }}</span>
                  @if (o.value === r.value && (r.columns || 1) === 1) { <app-icon name="check" /> }
                </button>
              }
            </div>
          }
        </div>
      </div>
    }`
})
export class ChoiceSheetComponent {
  choices = inject(ChoiceService);
  /** The faces' groups, in the order they first appear. */
  groups(r: ChoiceRequest) {
    const names = [...new Set(r.options.map(o => o.group ?? ''))];
    return names.map(name => ({ name, options: r.options.filter(o => (o.group ?? '') === name) }));
  }
  pick(r: ChoiceRequest, value: string) {
    this.choices.close();
    r.pick(value);
  }
}

/** A field showing what's chosen; tapping it opens the list. */
@Component({
  selector: 'app-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: 'block' },
  template: `
    <button type="button" class="choice" [class.choice-small]="small()" [disabled]="disabled()" aria-haspopup="listbox"
            [attr.aria-label]="title() + (current() ? ': ' + current()!.label : '')" (click)="open()">
      <span class="min-w-0 flex-1 truncate">{{ current()?.label || placeholder() || title() }}</span>
      <app-icon name="chevron" [size]="16" class="choice-arrow" />
    </button>`
})
export class ChoiceComponent {
  private choices = inject(ChoiceService);
  options = input.required<Choice[]>();
  value = input<string>('');
  title = input.required<string>();
  placeholder = input('');
  columns = input(1);
  small = input(false);
  disabled = input(false);
  picked = output<string>();

  current = computed(() => this.options().find(o => o.value === this.value()) ?? null);

  open() {
    this.choices.show({ title: this.title(), options: this.options(), value: this.value(), columns: this.columns(), pick: v => this.picked.emit(v) });
  }
}
