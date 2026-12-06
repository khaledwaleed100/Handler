import { teamTitle } from '../../core/team-names';
import { TiltDirective } from './tilt.directive';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { MatchWithPlayers } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { shareCard } from '../../core/share-card';
import { publicName } from '../../core/util';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';

/**
 * Player of the Match, voted by the players after each game. Its own look (floodlit night
 * stadium) so it never gets confused with Player of the Week (fire) or Month (black and gold).
 */
@Component({
  selector: 'app-mvp-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, AvatarComponent, IconComponent, TiltDirective],
  template: `
    @let m = match();
    @if (player(); as p) {
      <!-- Centring lives out here: margins on the captured box would shift the saved picture. -->
      <div class="pop mx-auto max-w-sm">
        <div #card appTilt class="relative overflow-hidden rounded-3xl text-white"
             style="background: radial-gradient(120% 70% at 50% 0%, #1f6a4b 0%, #13201c 40%, #0b1110 78%); border: 2px solid rgba(212,173,85,.5); color: #f2ecdc">
          <!-- floodlight beams -->
          <div class="pointer-events-none absolute inset-0" style="background: conic-gradient(from 150deg at 12% -6%, transparent 0 8deg, rgba(255,255,255,.10) 14deg, transparent 24deg), conic-gradient(from 186deg at 88% -6%, transparent 0 8deg, rgba(255,255,255,.10) 14deg, transparent 24deg)"></div>
          <div class="relative px-6 pb-6 pt-5 text-center">
            <div class="text-[11px] font-black uppercase tracking-[0.22em]" style="color: #d4ad55">{{ groupName() }}</div>
            <div class="mt-1 text-sm font-black uppercase tracking-[0.3em]">{{ 'match.potm' | t }}</div>
            <div class="mx-auto mt-4 w-fit p-[5px]" style="background: linear-gradient(160deg, #e6c77a, #a8802a); clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)">
              <div class="flex h-32 w-28 items-center justify-center" style="background: #0b1110; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)">
                <app-avatar [url]="p.avatarUrl" [name]="publicName(p)" [size]="5.5" />
              </div>
            </div>
            <div class="mt-3 text-3xl font-black uppercase leading-tight">{{ publicName(p) }}</div>
            <div class="mt-1 text-xs font-bold uppercase tracking-wider" style="color: #d4ad55">{{ ('pos.' + p.position) | t }}</div>
            <div class="mt-3 flex flex-wrap justify-center gap-2 text-sm font-black">
              @if (stats().goals) { <span class="rounded-full px-3 py-1" style="background: rgba(255,255,255,.12)">{{ 'match.nGoals' | t: { n: stats().goals } }}</span> }
              @if (won()) { <span class="rounded-full px-3 py-1" style="background: rgba(212,173,85,.22)">{{ 'match.wonMatch' | t }}</span> }
            </div>
            <div class="mt-4 border-t pt-3" style="border-color: rgba(255,255,255,.15)">
              @if (m.score) {
                <div class="text-lg font-black num" dir="ltr">{{ teamName('a') }} {{ m.score.a }} – {{ m.score.b }} {{ teamName('b') }}</div>
              }
              <div class="mt-1 text-xs font-semibold opacity-80">{{ m.place }} · {{ i18n.date(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short' }) }}</div>
            </div>
          </div>
        </div>
        <button class="btn btn-soft btn-block mt-2" [disabled]="sharing()" (click)="share()">
          <app-icon name="share" [size]="18" /> {{ 'poll.shareCard' | t }}
        </button>
      </div>
    }`
})
export class MvpCardComponent {
  i18n = inject(I18n);
  private ui = inject(Ui);
  match = input.required<MatchWithPlayers>();
  teamName = (which: 'a' | 'b') => teamTitle((k, p) => this.i18n.t(k, p), this.match().teamNames, which);
  groupName = input('');
  card = viewChild<ElementRef<HTMLElement>>('card');
  readonly publicName = publicName;
  sharing = signal(false);

  player = computed(() => {
    const id = this.match().mvp;
    return id ? this.match().players[id] : null;
  });
  stats = computed(() => this.match().stats.find(s => s.player === this.match().mvp) ?? { goals: 0 });
  won = computed(() => {
    const m = this.match();
    if (!m.score || !m.mvp || m.score.a === m.score.b) return false;
    return m.score.a > m.score.b ? m.teamA.includes(m.mvp) : m.teamB.includes(m.mvp);
  });

  async share() {
    const p = this.player();
    if (!p) return;
    this.sharing.set(true);
    try {
      await shareCard(this.card()?.nativeElement ?? null, 'player-of-the-match.png',
        this.i18n.t('match.potmText', { name: publicName(p), place: this.match().place }), this.ui, this.i18n);
    } finally {
      this.sharing.set(false);
    }
  }
}
