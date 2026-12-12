import { Injectable, signal } from '@angular/core';
import { PublicPlayer } from '../../core/models';

/** Something that can be done with the player on show, e.g. swapping them in the team editor. */
export interface PhotoAction { label: string; primary?: boolean; run: () => void }

/** What is being looked at, and where the photo came from (so it can grow out of there and shrink back). */
export interface PhotoView {
  url: string | null;
  name: string;
  from: { left: number; top: number; width: number; height: number } | null;
  /** Shown under the photo: position, crest, record. */
  player: PublicPlayer | null;
  actions?: PhotoAction[];
}

/** One big-photo viewer for the whole app: press a photo and it grows from where it was. */
@Injectable({ providedIn: 'root' })
export class PhotoViewerService {
  readonly shown = signal<PhotoView | null>(null);
  readonly closing = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** `source` is the element that was pressed; measured right now, before anything on the page moves. */
  show(opts: { url: string | null; name: string; source?: Element | null; player?: PublicPlayer | null; actions?: PhotoAction[] }) {
    if (this.timer) clearTimeout(this.timer);
    const r = opts.source?.getBoundingClientRect();
    this.closing.set(false);
    this.shown.set({
      url: opts.url, name: opts.name, player: opts.player ?? null, actions: opts.actions,
      from: r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
    });
  }

  /** Shrinks back to where it came from, then goes. */
  close() {
    if (!this.shown() || this.closing()) return;
    this.closing.set(true);
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.timer = setTimeout(() => { this.shown.set(null); this.closing.set(false); }, still ? 0 : 280);
  }
}
