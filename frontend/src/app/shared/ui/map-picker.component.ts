import { ChangeDetectionStrategy, Component, ElementRef, computed, output, signal, viewChild } from '@angular/core';
import { TPipe } from '../../core/i18n/i18n.service';
import { SheetDirective } from '../../core/popup.service';

const TILE = 256;
/** Where the map opens before anything is chosen (Cairo). */
const HOME = { lat: 30.0444, lng: 31.2357 };
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const toX = (lng: number, z: number) => ((lng + 180) / 360) * TILE * 2 ** z;
const toY = (lat: number, z: number) => {
  const r = (clampLat(lat) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};
const toLng = (x: number, z: number) => (x / (TILE * 2 ** z)) * 360 - 180;
const toLat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (TILE * 2 ** z)))) * 180) / Math.PI;

/**
 * Drop a pin on a pitch. Drag the map so the pin sits on it, then confirm: the pin stays in the
 * middle, which works the same with a finger or a mouse. Map pictures come from OpenStreetMap.
 */
@Component({
  selector: 'app-map-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective],
  template: `
    <div class="sheet-backdrop" appSheet (dismiss)="closed.emit()" (click)="closed.emit()">
      <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="'venue.pick' | t" (click)="$event.stopPropagation()">
        <div class="sheet-handle"></div>
        <h2 class="mb-1 text-lg font-black">{{ 'venue.pick' | t }}</h2>
        <p class="hint mb-2">{{ 'venue.dragHint' | t }}</p>
        <div #box class="map-box" dir="ltr" tabindex="0" (keydown)="key($event)"
             (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up()" (pointercancel)="up()">
          @for (t of tiles(); track t.key) {
            <img [src]="t.src" [style.transform]="'translate(' + t.left + 'px,' + t.top + 'px)'" alt="" draggable="false" referrerpolicy="origin" />
          }
          <span class="map-pin" aria-hidden="true"></span>
          <div class="map-zoom">
            <button type="button" class="icon-btn" [attr.aria-label]="'venue.zoomIn' | t" (click)="zoom(1)" (pointerdown)="$event.stopPropagation()">+</button>
            <button type="button" class="icon-btn" [attr.aria-label]="'venue.zoomOut' | t" (click)="zoom(-1)" (pointerdown)="$event.stopPropagation()">−</button>
          </div>
          <a class="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" (pointerdown)="$event.stopPropagation()">© OpenStreetMap</a>
        </div>
        <button type="button" class="btn btn-ghost btn-block mt-2" (click)="locate()">{{ 'venue.mine' | t }}</button>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-ghost" (click)="closed.emit()">{{ 'app.cancel' | t }}</button>
          <button type="button" class="btn btn-primary" (click)="confirm()">{{ 'venue.use' | t }}</button>
        </div>
      </div>
    </div>`
})
export class MapPickerComponent {
  /** The chosen spot, as a link that opens in the phone's maps app. */
  picked = output<string>();
  closed = output<void>();
  private box = viewChild<ElementRef<HTMLElement>>('box');
  private center = signal(HOME);
  private level = signal(12);
  private from: { x: number; y: number } | null = null;

  tiles = computed(() => {
    const z = this.level();
    const c = this.center();
    const width = this.box()?.nativeElement.clientWidth || 360;
    const height = this.box()?.nativeElement.clientHeight || 260;
    const left = toX(c.lng, z) - width / 2;
    const top = toY(c.lat, z) - height / 2;
    const list: { key: string; src: string; left: number; top: number }[] = [];
    const max = 2 ** z;
    for (let x = Math.floor(left / TILE); x * TILE < left + width; x++) {
      for (let y = Math.floor(top / TILE); y * TILE < top + height; y++) {
        if (y < 0 || y >= max) continue;
        list.push({ key: `${z}/${x}/${y}`, src: `https://tile.openstreetmap.org/${z}/${((x % max) + max) % max}/${y}.png`, left: Math.round(x * TILE - left), top: Math.round(y * TILE - top) });
      }
    }
    return list;
  });

  private pan(dx: number, dy: number) {
    const z = this.level();
    const c = this.center();
    this.center.set({ lat: clampLat(toLat(toY(c.lat, z) - dy, z)), lng: toLng(toX(c.lng, z) - dx, z) });
  }

  down(e: PointerEvent) {
    this.from = { x: e.clientX, y: e.clientY };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* still works over the map */ }
  }
  move(e: PointerEvent) {
    if (!this.from) return;
    this.pan(e.clientX - this.from.x, e.clientY - this.from.y);
    this.from = { x: e.clientX, y: e.clientY };
  }
  up() { this.from = null; }

  key(e: KeyboardEvent) {
    const step: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
    if (step[e.key]) { e.preventDefault(); this.pan(...step[e.key]); }
    if (e.key === '+') this.zoom(1);
    if (e.key === '-') this.zoom(-1);
  }

  zoom(by: number) { this.level.update(z => Math.max(5, Math.min(18, z + by))); }

  locate() {
    navigator.geolocation?.getCurrentPosition(p => {
      this.center.set({ lat: p.coords.latitude, lng: p.coords.longitude });
      this.level.set(16);
    }, () => { /* no permission: drag instead */ });
  }

  confirm() {
    const c = this.center();
    this.picked.emit(`https://www.google.com/maps/search/?api=1&query=${c.lat.toFixed(6)},${c.lng.toFixed(6)}`);
  }
}
