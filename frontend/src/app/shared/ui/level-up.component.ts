import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { SheetDirective } from '../../core/popup.service';
import { celebrate } from '../../core/celebrate';
import { EarnedBadge } from '../../core/models';
import { MedalCrestComponent } from './medal-crest.component';

/**
 * The private "new medal" moment: the first time you open the app after reaching a new tier.
 * This phone remembers the tiers it has shown, so each one plays once.
 */
@Component({
  selector: 'app-level-up',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, SheetDirective, MedalCrestComponent],
  template: `
    @if (shown(); as s) {
      <div class="sheet-backdrop levelup-backdrop" appSheet (dismiss)="close()" (click)="close()">
        <div class="levelup-card" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="levelup-rays" aria-hidden="true"></div>
          <div class="levelup-crest"><app-medal-crest [key]="s.medal.key" [tier]="s.medal.tier" [size]="11" [arrive]="true" /></div>
          <div class="display mt-4 text-3xl">{{ ('earned.tier' + s.medal.tier) | t }} · {{ ('earned.' + s.medal.key) | t }}</div>
          <p class="mt-2 text-sm muted">{{ 'levelUp.hint' | t }}</p>
          <button type="button" class="btn btn-primary btn-block mt-5" (click)="close()">{{ 'levelUp.ok' | t }}</button>
        </div>
      </div>
    }`
})
export class LevelUpComponent {
  private auth = inject(AuthService);
  shown = signal<{ medal: EarnedBadge } | null>(null);

  private key = computed(() => {
    const id = this.auth.player()?._id;
    return id ? `seenMedals:${id}` : null;
  });

  constructor() {
    effect(() => {
      const earned = this.auth.player()?.earned;
      const key = this.key();
      if (!earned || !key) return;
      untracked(() => {
        let saved: Record<string, number> | null = null;
        try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* storage blocked */ }
        const seen = saved ?? {};
        const fresh = earned.filter(e => e.tier > (seen[e.key] || 0)).sort((a, b) => b.tier - a.tier)[0];
        this.remember(key, { ...seen, ...Object.fromEntries(earned.map(e => [e.key, e.tier])) });
        // The first time on this phone there's nothing to compare with: no pop-up.
        if (!saved || !fresh) return;
        this.shown.set({ medal: fresh });
        setTimeout(() => celebrate({ count: fresh.tier > 2 ? 220 : 90 }), 450);
      });
    });
  }

  close() {
    this.shown.set(null);
  }

  private remember(key: string, tiers: Record<string, number>) {
    try { localStorage.setItem(key, JSON.stringify(tiers)); } catch { /* storage blocked */ }
  }
}
