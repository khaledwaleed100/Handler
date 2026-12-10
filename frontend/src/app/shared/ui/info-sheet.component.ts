import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { InfoService, InfoTopic } from '../../core/info.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { PlayerStyle } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { CharacterComponent } from './character.component';

/** Screens whose explanation includes the crests and levels. */
const WITH_CRESTS: InfoTopic[] = ['squad', 'player', 'me'];
const CRESTS: { style: PlayerStyle; skills: string[] }[] = [
  { style: 'rocket', skills: ['pace'] }, { style: 'finisher', skills: ['attack'] }, { style: 'playmaker', skills: ['passing'] },
  { style: 'wall', skills: ['defence'] }, { style: 'engine', skills: ['physical'] }, { style: 'keeper', skills: ['goalkeeping'] },
  { style: 'falcon', skills: ['pace', 'attack'] }, { style: 'panther', skills: ['pace', 'passing'] }, { style: 'wolf', skills: ['attack', 'passing'] },
  { style: 'tiger', skills: ['attack', 'physical'] }, { style: 'owl', skills: ['passing', 'defence'] }, { style: 'bear', skills: ['defence', 'physical'] },
  { style: 'greyhound', skills: ['pace', 'defence'] }, { style: 'buffalo', skills: ['pace', 'physical'] },
  { style: 'shark', skills: ['attack', 'physical'] }, { style: 'orca', skills: ['passing', 'physical'] },
  { style: 'lion', skills: ['everything'] }
];

/** Explains the screen you're on. Closes with the button, a tap outside, or Back. */
@Component({
  selector: 'app-info-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, CharacterComponent],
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
            <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              @for (c of list; track c.style) {
                <div class="sunk flex items-center gap-3 p-3">
                  <app-character [style]="c.style" [size]="3.25" />
                  <div class="min-w-0">
                    <div class="font-bold">{{ ('style.' + c.style) | t }} <span class="text-xs font-semibold muted">· {{ skillsText(c.skills) }}</span></div>
                    <div class="text-sm muted">{{ ('styleHint.' + c.style) | t }}</div>
                  </div>
                </div>
              }
            </div>
            <h3 class="mt-5 font-black">{{ 'info.levels.title' | t }}</h3>
            <p class="mt-1 text-sm muted">{{ 'info.levels.text' | t }}</p>
            <div class="mt-3 grid grid-cols-5 gap-1 text-center text-xs font-bold">
              @for (n of [1, 2, 3, 4, 5]; track n) {
                <div class="flex flex-col items-center gap-1"><app-character [style]="'rocket'" [size]="3.25" [tier]="n * 3 - 2" />{{ ('level.' + n) | t }}</div>
              }
            </div>
            <!-- The three steps of one level. -->
            <div class="mt-3 flex justify-center gap-5 text-center text-xs font-bold">
              @for (s of [1, 2, 3]; track s) {
                <div class="flex flex-col items-center gap-1"><app-character [style]="'playmaker'" [size]="3" [tier]="6 + s" />{{ ('level.3' | t) + ' ' + ['I', 'II', 'III'][s - 1] }}</div>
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
  readonly list = CRESTS;
  /** "Pace + Attack", or "Everything" for the all-rounder. */
  skillsText = (skills: string[]) => skills.map(s => this.i18n.t(s === 'everything' ? 'info.everything' : 'attr.' + s)).join(' + ');
  lines = computed(() => {
    const topic = this.info.topic();
    return topic ? this.i18n.t(`info.${topic}.text`).split('\n') : [];
  });
  crests = computed(() => !!this.info.topic() && WITH_CRESTS.includes(this.info.topic()!));
  close = () => this.info.topic.set(null);
}
