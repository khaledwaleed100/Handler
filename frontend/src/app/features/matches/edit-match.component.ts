import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { MatchWithPlayers, Venue } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { Ui } from '../../core/ui.service';
import { toIso } from '../../core/util';
import { IconComponent } from '../../shared/ui/icon.component';
import { MapPickerComponent } from '../../shared/ui/map-picker.component';
import { TimePickerComponent } from '../../shared/ui/time-picker.component';

const two = (n: number) => String(n).padStart(2, '0');

/** The organizer changes a match by hand: place, day, time, players and map. Teams and replies stay. */
@Component({
  selector: 'app-edit-match',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TPipe, SheetDirective, IconComponent, MapPickerComponent, TimePickerComponent],
  template: `
    <div class="sheet-backdrop" appSheet (dismiss)="closed.emit()" (click)="closed.emit()">
      <form class="sheet" (click)="$event.stopPropagation()" (ngSubmit)="save()">
        <div class="sheet-handle"></div>
        <h2 class="mb-4 text-lg font-black">{{ 'match.editTitle' | t }}</h2>
        <label class="field" [attr.data-error]="'field.required' | t"><span>{{ 'match.place' | t }}</span>
          <input class="input" name="place" [ngModel]="place()" (ngModelChange)="setPlace($event)" required maxlength="80" list="edit-places" />
          <datalist id="edit-places">@for (v of venues(); track v._id) { <option [value]="v.name"></option> }</datalist>
        </label>
        <label class="field" [attr.data-error]="'field.required' | t"><span>{{ 'match.date' | t }}</span>
          <input class="input" type="date" name="date" [ngModel]="date()" (ngModelChange)="date.set($event)" required /></label>
        <div class="field"><span>{{ 'match.time' | t }}</span>
          <app-time-picker [value]="time()" (valueChange)="time.set($event)" /></div>
        <label class="field"><span>{{ 'match.capacity' | t }}</span>
          <input class="input num" type="number" name="capacity" [ngModel]="capacity()" (ngModelChange)="capacity.set($event)" min="2" max="22" inputmode="numeric" /></label>
        <label class="field"><span>{{ 'match.mapLink' | t }} <span class="muted">({{ 'app.optional' | t }})</span></span>
          <input class="input" type="url" name="mapUrl" [ngModel]="mapUrl()" (ngModelChange)="mapUrl.set($event)" dir="ltr" placeholder="https://maps.google.com/…" /></label>
        <button type="button" class="btn btn-soft btn-block mb-4" (click)="picking.set(true)"><app-icon name="pin" [size]="18" /> {{ 'venue.pick' | t }}</button>

        @if (moved()) {
          <label class="mb-4 flex items-start gap-3">
            <input type="checkbox" name="tell" [ngModel]="tell()" (ngModelChange)="tell.set($event)" class="mt-0.5 h-5 w-5 shrink-0 accent-emerald-500" />
            <span><span class="block text-sm font-semibold">{{ 'match.tellPlayers' | t }}</span><span class="hint !mt-0.5 block">{{ 'match.tellHint' | t }}</span></span>
          </label>
        }

        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-ghost" (click)="closed.emit()">{{ 'app.cancel' | t }}</button>
          <button class="btn btn-primary" [disabled]="busy() || place().trim().length < 2 || !date()">{{ 'app.save' | t }}</button>
        </div>
      </form>
    </div>
    @if (picking()) {
      <app-map-picker (picked)="mapUrl.set($event); picking.set(false)" (closed)="picking.set(false)" />
    }`
})
export class EditMatchComponent implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  private i18n = inject(I18n);
  match = input.required<MatchWithPlayers>();
  saved = output<MatchWithPlayers>();
  closed = output<void>();

  place = signal('');
  date = signal('');
  time = signal('20:00');
  capacity = signal(10);
  mapUrl = signal('');
  tell = signal(true);
  venues = signal<Venue[]>([]);
  picking = signal(false);
  busy = signal(false);

  ngOnInit() {
    const m = this.match();
    const at = new Date(m.kickoff);
    this.place.set(m.place);
    this.date.set(`${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`);
    this.time.set(`${two(at.getHours())}:${two(at.getMinutes())}`);
    this.capacity.set(m.capacity);
    this.mapUrl.set(m.mapUrl || '');
    this.api.venues().then(v => this.venues.set(v)).catch(() => {});
  }

  /** Picking a saved pitch brings its map link with it; a new place must not keep the old pitch's map. */
  setPlace(place: string) {
    this.place.set(place);
    const saved = this.venues().find(v => v.name.toLowerCase() === place.trim().toLowerCase());
    if (saved?.mapUrl) this.mapUrl.set(saved.mapUrl);
    else if (this.mapUrl() === this.match().mapUrl && place.trim() !== this.match().place) this.mapUrl.set('');
    else if (place.trim() === this.match().place) this.mapUrl.set(this.match().mapUrl || '');
  }

  private kickoff = () => toIso(this.date(), this.time());

  /** The time or place differs from what players were told. */
  moved() {
    return this.place().trim() !== this.match().place || (!!this.date() && +new Date(this.kickoff()) !== +new Date(this.match().kickoff));
  }

  async save() {
    this.busy.set(true);
    try {
      const m = await this.api.updateMatch(this.match()._id, {
        place: this.place().trim(),
        mapUrl: this.mapUrl().trim(),
        kickoff: this.kickoff(),
        capacity: Number(this.capacity()),
        tell: this.moved() && this.tell()
      });
      this.ui.toast(this.i18n.t('app.saved'));
      this.saved.emit(m);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }
}
