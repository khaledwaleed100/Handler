import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { SheetDirective } from '../../core/popup.service';
import { celebrate } from '../../core/celebrate';
import { PlayerStyle } from '../../core/models';
import { CharacterComponent, tierName } from './character.component';

/**
 * The private "you went up" moment: the first time you open the app after reaching a new step
 * (small celebration) or a whole new level (big one). Only you see it. This phone remembers the
 * best tier it has shown, so it plays once; a new year starts again from wherever you are.
 */
@Component({
  selector: 'app-level-up',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, CharacterComponent],
  template: `
    @if (shown(); as s) {
      <div class="sheet-backdrop levelup-backdrop" appSheet (dismiss)="close()" (click)="close()">
        <div class="levelup-card" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="levelup-rays" aria-hidden="true"></div>
          <div class="levelup-crest"><app-character [style]="s.style" [size]="8" [tier]="s.tier" /></div>
          <div class="eyebrow mt-4">{{ (s.newLevel ? 'levelUp.newLevel' : 'levelUp.newStep') | t }}</div>
          <div class="display mt-1 text-4xl">{{ 'levelUp.reached' | t: { name: s.name } }}</div>
          <p class="mt-2 text-sm muted">{{ 'levelUp.hint' | t }}</p>
          <button type="button" class="btn btn-primary btn-block mt-5" (click)="close()">{{ 'levelUp.ok' | t }}</button>
        </div>
      </div>
    }`
})
export class LevelUpComponent {
  private auth = inject(AuthService);
  private i18n = inject(I18n);
  shown = signal<{ tier: number; style: PlayerStyle; name: string; newLevel: boolean } | null>(null);

  private key = computed(() => {
    const id = this.auth.player()?._id;
    return id ? `seenTier:${id}:${new Date().getFullYear()}` : null;
  });

  constructor() {
    effect(() => {
      const p = this.auth.player();
      const key = this.key();
      const tier = p?.myTier;
      if (!p || !key || !tier) return;
      untracked(() => {
        const seen = Number(localStorage.getItem(key) || 0);
        this.remember(key, tier);
        // The first time on this phone (or this year) there's nothing to compare with: no pop-up.
        if (!seen || tier <= seen) return;
        const newLevel = Math.ceil(tier / 3) > Math.ceil(seen / 3);
        this.shown.set({ tier, style: p.style, name: tierName(k => this.i18n.t(k), tier), newLevel });
        setTimeout(() => celebrate({ count: newLevel ? 220 : 90 }), 450);
      });
    });
  }

  close() {
    this.shown.set(null);
  }

  private remember(key: string, tier: number) {
    try { localStorage.setItem(key, String(Math.max(tier, Number(localStorage.getItem(key) || 0)))); } catch { /* storage blocked */ }
  }
}
