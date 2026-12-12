import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { InfoService, InfoTopic } from '../../core/info.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { SheetDirective } from '../../core/popup.service';
import { MedalCrestComponent } from './medal-crest.component';

/** Screens whose explanation includes the crest. */
const WITH_CRESTS: InfoTopic[] = ['squad', 'player', 'me'];
/** Explains the screen you're on. Closes with the button, a tap outside, or Back. */
@Component({
  selector: 'app-info-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, MedalCrestComponent],
  template: `
    @if (info.topic(); as topic) {
      <div class="sheet-backdrop" appSheet (dismiss)="close()" (click)="close()">
        <div class="sheet" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>
          <h2 class="text-lg font-black">{{ ('info.' + topic + '.title') | t }}</h2>
          <ul class="mt-3 flex flex-col gap-2 text-sm">
            @for (line of lines(); track $index) {
              <li class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style="background: var(--primary)"></span><span>{{ line }}</span></li>
            }
          </ul>
          @if (crests()) {
            <h3 class="mt-5 font-black">{{ 'info.crests.title' | t }}</h3>
            <p class="mt-1 text-sm muted">{{ 'info.crests.text' | t }}</p>
            <div class="mt-3 grid grid-cols-3 gap-2 text-center text-xs font-bold">
              @for (n of [1, 2, 3, 4, 5, 6]; track n) {
                <div class="flex flex-col items-center gap-1"><app-medal-crest key="goals" [tier]="n" [size]="4.75" />{{ ('earned.tier' + n) | t }}</div>
              }
            </div>
          }
          <button type="button" class="btn btn-primary btn-block mt-5" (click)="close()">{{ 'info.gotIt' | t }}</button>
        </div>
      </div>
    }`
})
export class InfoSheetComponent {
  private i18n = inject(I18n);
  info = inject(InfoService);
  lines = computed(() => {
    const topic = this.info.topic();
    return topic ? this.i18n.t(`info.${topic}.text`).split('\n') : [];
  });
  crests = computed(() => !!this.info.topic() && WITH_CRESTS.includes(this.info.topic()!));
  close = () => this.info.topic.set(null);
}
