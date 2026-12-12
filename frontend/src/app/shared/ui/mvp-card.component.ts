import { TiltDirective } from './tilt.directive';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { celebrate } from '../../core/celebrate';
import { firstTime } from '../../core/motion';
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
            <!-- The podium: winner in the middle and biggest; 2nd and 3rd beside. Sizes are shares of the
                 card's width, so it looks the same on every phone and in the shared picture. -->
            <div class="mt-4 flex items-end justify-center gap-[3%]">
              @for (s of podium(); track s.id) {
                <div class="flex min-w-0 flex-col items-center text-center" [class.podium-in]="reveal()" [style.--d]="delay(s.rank)" [style.width.%]="s.rank === 1 ? (podium().length === 1 ? 40 : 38) : 26">
                  <div class="potm-hex w-full" [style.background]="metal[s.rank]">
                    <div class="potm-hex-in"><div class="w-[80%]"><app-avatar [url]="s.p.avatarUrl" [name]="publicName(s.p)" [fill]="true" /></div></div>
                  </div>
                  <div class="mt-2 line-clamp-2 w-full break-words font-black uppercase leading-tight" [class.text-3xl]="podium().length === 1"
                       [class.text-lg]="s.rank === 1 && podium().length > 1" [class.text-xs]="s.rank !== 1">{{ podium().length === 1 ? publicName(s.p) : firstName(s.p) }}</div>
                  @if (podium().length > 1) {
                    <div class="mt-0.5 whitespace-nowrap text-[11px] font-bold" [style.color]="s.rank === 1 ? '#e6c77a' : 'rgba(242,236,220,.75)'">{{ ('match.rank' + s.rank) | t }}</div>
                  }
                </div>
              }
            </div>
            @if (podium().length === 1) { <div class="mt-1 text-xs font-bold uppercase tracking-wider" style="color: #d4ad55">{{ ('pos.' + p.position) | t }}</div> }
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
export class MvpCardComponent implements OnInit {
  /** The first time this card is seen, the podium fills from third place to the winner. */
  reveal = signal(false);
  delay = (rank: number) => (this.podium().length - rank) * 0.9 + 0.3 + 's';
  private confetti: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => { if (this.confetti) clearTimeout(this.confetti); });
  }

  ngOnInit() {
    if (!this.player() || !firstTime('reveal:' + this.match()._id)) return;
    this.reveal.set(true);
    this.confetti = setTimeout(() => celebrate({ count: 160 }), ((this.podium().length - 1) * 0.9 + 0.7) * 1000);
  }

  i18n = inject(I18n);
  private ui = inject(Ui);
  match = input.required<MatchWithPlayers>();
  teamName = (which: 'a' | 'b') => this.i18n.t(which === 'a' ? 'match.teamA' : 'match.teamB');
  groupName = input('');
  card = viewChild<ElementRef<HTMLElement>>('card');
  readonly publicName = publicName;
  /** On the podium names are short: just the first name. */
  firstName = (p: Parameters<typeof publicName>[0]) => publicName(p).split(' ')[0];
  sharing = signal(false);

  /** Frame colours: gold, silver, bronze. */
  readonly metal: Record<number, string> = {
    1: 'linear-gradient(160deg, #e6c77a, #a8802a)', 2: 'linear-gradient(160deg, #f4f6f8, #8f98a3)', 3: 'linear-gradient(160deg, #e0a36d, #8a4f22)'
  };
  /** Up to three, in podium order: 2nd, 1st, 3rd (or 1st, 2nd when there are two). */
  podium = computed(() => {
    const m = this.match();
    const top = (m.mvpTop?.length ? m.mvpTop : m.mvp ? [{ player: m.mvp }] : [])
      .map((t, i) => ({ id: t.player, rank: i + 1, p: m.players[t.player] }))
      .filter(t => t.p);
    return top.length === 3 ? [top[1], top[0], top[2]] : top;
  });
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
