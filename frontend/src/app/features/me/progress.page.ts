import { TiltDirective } from '../../shared/ui/tilt.directive';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Progress } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { CharacterComponent, tierName } from '../../shared/ui/character.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

/**
 * My progress, for my eyes only: my level (best this year), the crests I've had, streaks,
 * this season's numbers and my best partner. No rating numbers, and nothing that goes down.
 */
@Component({
  selector: 'app-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TPipe, AvatarComponent, CharacterComponent, IconComponent, SkeletonComponent, TiltDirective],
  template: `
    <div class="page">
      <header class="page-head">
        <a routerLink="/me" class="icon-btn" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <h1 class="page-title">{{ 'prog.title' | t }}</h1>
      </header>

      @if (data(); as p) {
        <div class="hero-card flex items-center gap-4 rise" appTilt>
          <app-character [style]="p.style" [size]="5" [level]="p.level" [tier]="p.tier" />
          <div class="min-w-0">
            <div class="text-xs font-bold uppercase tracking-widest gold">{{ 'me.level' | t }}</div>
            <div class="display text-4xl">{{ p.tier ? tierName(p.tier) : (('level.' + p.level) | t) }}</div>
            <div class="text-sm opacity-80">{{ ('style.' + p.style) | t }} · {{ ('styleHint.' + p.style) | t }}</div>
          </div>
        </div>
        <p class="hint">{{ 'prog.private' | t }}</p>

        <h2 class="section-title">{{ 'prog.streaks' | t }}</h2>
        <div class="grid grid-cols-2 gap-2">
          <div class="card card-pad">
            <span class="flame gold" [class.lit]="(p.streaks.attendance || 0) >= 3" [style.--flame]="flame(p.streaks.attendance)"><app-icon name="flame" /></span>
            <div class="display mt-1 text-4xl">{{ p.streaks.attendance || 0 }}</div>
            <div class="text-xs font-bold">{{ 'prog.attendanceStreak' | t }}</div>
            <div class="text-xs muted">{{ 'prog.best' | t: { n: p.streaks.bestAttendance || 0 } }}</div>
          </div>
          <div class="card card-pad">
            <app-icon name="shield" class="gold" />
            <div class="display mt-1 text-4xl">{{ p.streaks.unbeaten || 0 }}</div>
            <div class="text-xs font-bold">{{ 'prog.unbeatenStreak' | t }}</div>
            <div class="text-xs muted">{{ 'prog.best' | t: { n: p.streaks.bestUnbeaten || 0 } }}</div>
          </div>
        </div>

        <h2 class="section-title">{{ 'prog.season' | t }}</h2>
        <div class="card grid grid-cols-3 text-center">
          <div class="p-3"><div class="display text-3xl">{{ p.season.played }}<span class="text-base muted">/{{ p.season.ofTotal }}</span></div><div class="text-[11px] muted">{{ 'prog.played' | t }}</div></div>
          <div class="p-3" style="border-inline-start: 1px solid var(--border)"><div class="display text-3xl">{{ p.season.mvp }}</div><div class="text-[11px] muted">{{ 'match.potm' | t }}</div></div>
          <div class="p-3" style="border-inline-start: 1px solid var(--border)"><div class="display text-3xl">{{ p.season.teamOfTheWeek }}</div><div class="text-[11px] muted">{{ 'poll.team' | t }}</div></div>
        </div>

        @if (p.partner; as d) {
          <h2 class="section-title">{{ (d.isDuo ? 'prog.duo' : 'prog.partner') | t }}</h2>
          <a class="card card-pad flex items-center gap-3" [routerLink]="['/squad', d.player._id]">
            <app-avatar [url]="d.player.avatarUrl" [name]="d.player.name" [size]="3" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ d.player.name }}</span>
              <span class="text-sm muted">{{ 'prog.together' | t: { n: d.together, w: d.wins } }}</span>
            </span>
            <app-character [style]="d.player.style" [size]="2.5" />
          </a>
        }

        <h2 class="section-title">{{ 'prog.milestones' | t }}</h2>
        <div class="card">
          @for (m of p.milestones; track m.level) {
            <div class="row-link !py-2.5" [class.divider]="!$first">
              <app-character [style]="p.style" [size]="2.25" [level]="m.level" [tier]="m.tier" />
              <span class="flex-1 font-bold">{{ m.tier ? tierName(m.tier) : (('level.' + m.level) | t) }}</span>
              <span class="text-xs muted">{{ i18n.date(m.at, { day: 'numeric', month: 'short' }) }}</span>
            </div>
          } @empty {
            <p class="card-pad text-center text-sm muted">{{ 'prog.noMilestones' | t }}</p>
          }
        </div>

        @if (p.crests.length) {
          <h2 class="section-title">{{ 'prog.crests' | t }}</h2>
          <div class="flex flex-wrap gap-3">
            @for (c of p.crests; track c.style) {
              <div class="card flex w-[6.5rem] flex-col items-center gap-1 p-3 text-center">
                <app-character [style]="c.style" [size]="3" />
                <span class="text-xs font-bold">{{ ('style.' + c.style) | t }}</span>
                <span class="text-[10px] muted">{{ i18n.date(c.at, { month: 'short', year: 'numeric' }) }}</span>
              </div>
            }
          </div>
        }
      } @else {
        <app-skeleton kind="profile" />
      }
    </div>`
})
export class ProgressPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);
  data = signal<Progress | null>(null);
  /** The flame grows with the streak: full size at 20 in a row. */
  flame = (n = 0) => 1 + Math.min(n, 20) * 0.045;
  tierName = (tier: number) => tierName(k => this.i18n.t(k), tier);

  async ngOnInit() {
    // The saved copy shows at once; the fresh one replaces it (or stays when offline).
    const saved = this.api.cached.progress();
    if (this.api.showNow(saved)) this.data.set(saved.data);
    try { this.data.set(await this.api.progress()); } catch (err) { if (saved) this.data.set(saved.data); else this.ui.error(err); }
  }
}
