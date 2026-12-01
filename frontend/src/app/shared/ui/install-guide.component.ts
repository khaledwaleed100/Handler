import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TPipe } from '../../core/i18n/i18n.service';
import { SheetDirective } from '../../core/popup.service';

/** True in Safari itself; false in other iPhone browsers and in-app browsers (WhatsApp, Instagram…). */
const isSafari = () => /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line|WhatsApp/.test(navigator.userAgent);

/**
 * iPhone and iPad don't let any website open "Add to Home Screen" itself, so this shows
 * exactly where to tap, with an arrow pointing at Safari's bar underneath.
 */
@Component({
  selector: 'app-install-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective],
  template: `
    <div class="sheet-backdrop" appSheet (dismiss)="closed.emit()" (click)="closed.emit()">
      <div class="sheet !mb-12" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
        <div class="sheet-handle"></div>
        <h2 class="text-lg font-black">{{ 'me.iosTitle' | t }}</h2>
        @if (!safari) { <p class="chip chip-warn mt-3 !whitespace-normal !rounded-xl !py-2">{{ 'me.iosOpenSafari' | t }}</p> }
        <ol class="mt-4 flex flex-col gap-3">
          <li class="sunk flex items-center gap-3 p-3">
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style="background: var(--primary-soft); color: var(--primary-strong)">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4 4 4M7 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>
            </span>
            <span class="text-sm font-semibold">1. {{ 'me.iosStep1' | t }}</span>
          </li>
          <li class="sunk flex items-center gap-3 p-3">
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style="background: var(--primary-soft); color: var(--primary-strong)">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>
            </span>
            <span class="text-sm font-semibold">2. {{ 'me.iosStep2' | t }}</span>
          </li>
          <li class="sunk flex items-center gap-3 p-3">
            <img src="assets/icons/icon-96x96.png" width="40" height="40" alt="" class="shrink-0 rounded-xl" />
            <span class="text-sm font-semibold">3. {{ 'me.iosStep3' | t }}</span>
          </li>
        </ol>
        <button class="btn btn-primary btn-block mt-4" (click)="closed.emit()">{{ 'app.done' | t }}</button>
      </div>
    </div>
    @if (safari) { <div class="install-arrow" aria-hidden="true">⬇</div> }`
})
export class InstallGuideComponent {
  closed = output<void>();
  readonly safari = isSafari();
}
