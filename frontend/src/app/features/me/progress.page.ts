import { RatingBoxComponent } from '../../shared/ui/rating-box.component';
import { FormChartComponent } from '../../shared/ui/form-chart.component';
import { TiltDirective } from '../../shared/ui/tilt.directive';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Progress } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { MedalCrestComponent } from '../../shared/ui/medal-crest.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

/**
 * My progress, for my eyes only: my best badges and the ones closest to their next tier, streaks,
 * this season's numbers and my best partner.
 */
@Component({
  selector: 'app-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RatingBoxComponent, FormChartComponent, RouterLink, TPipe, AvatarComponent, MedalCrestComponent, IconComponent, SkeletonComponent, TiltDirective],
  template: `
    <div class="page">
      <header class="page-head">
        <a routerLink="/me" class="icon-btn" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <h1 class="page-title">{{ 'prog.title' | t }}</h1>
      </header>

      @if (data(); as p) {
        <div class="hero-card flex items-center gap-4 rise" appTilt>
          <div class="flex shrink-0">
            @for (m of best(p); track m.key) { <app-medal-crest [key]="m.key" [tier]="m.tier" [size]="3.5" /> }
          </div>
          <div class="min-w-0">
            <div class="display text-4xl">{{ earnedCount(p) }}</div>
            <div class="text-sm opacity-80">{{ 'prog.medals' | t }}</div>
          </div>
        </div>
        <p class="hint">{{ 'prog.private' | t }}</p>

        <h2 class="section-title">{{ 'prog.next' | t }}</h2>
        <div class="card">
          @for (m of closest(p); track m.key) {
            <div class="card-pad !py-2.5" [class.divider]="!$first">
              <div class="flex justify-between gap-2 text-sm font-bold">
                <span>{{ ('earned.' + m.key) | t }} · {{ ('earned.tier' + (m.tier + 1)) | t }}</span>
                <span class="num" dir="ltr">{{ m.n }}/{{ m.next }}</span>
              </div>
              <div class="progress mt-1"><div [style.width.%]="(m.n / m.next!) * 100"></div></div>
            </div>
          }
        </div>

        <app-form-chart [points]="p.trend || []" />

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
        <div class="card grid grid-cols-2 text-center">
          <div class="p-3"><div class="display text-3xl">{{ p.season.played }}<span class="text-base muted">/{{ p.season.ofTotal }}</span></div><div class="text-[11px] muted">{{ 'prog.played' | t }}</div></div>
          <div class="p-3" style="border-inline-start: 1px solid var(--border)"><div class="display text-3xl">{{ p.season.mvp }}</div><div class="text-[11px] muted">{{ 'match.potm' | t }}</div></div>
        </div>

        @if (p.partner; as d) {
          <h2 class="section-title">{{ (d.isDuo ? 'prog.duo' : 'prog.partner') | t }}</h2>
          <a class="card card-pad flex items-center gap-3" [routerLink]="['/squad', d.player._id]">
            <app-avatar [url]="d.player.avatarUrl" [name]="d.player.name" [size]="3" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ d.player.name }}</span>
              <span class="text-sm muted">{{ 'prog.together' | t: { n: d.together, w: d.wins } }}</span>
            </span>
            <app-rating [value]="d.player.overall" />
          </a>
        }

      } @else {
        <app-skeleton kind="profile" [failed]="failed()" (retry)="load()" />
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
  earnedCount = (p: Progress) => p.medals.filter(m => m.tier).length;
  best = (p: Progress) => p.medals.filter(m => m.tier).sort((a, b) => b.tier - a.tier || b.n - a.n).slice(0, 3);
  /** The three medals nearest their next tier. */
  closest = (p: Progress) => p.medals.filter(m => m.next).sort((a, b) => b.n / b.next! - a.n / a.next!).slice(0, 3);

  failed = signal(false);

  ngOnInit() { this.load(); }

  async load() {
    // The saved copy shows at once; the fresh one replaces it (or stays when offline).
    const saved = this.api.cached.progress();
    if (this.api.showNow(saved)) this.data.set(saved.data);
    this.failed.set(false);
    try { this.data.set(await this.api.progress()); } catch (err) { if (saved) this.data.set(saved.data); else { this.ui.error(err); this.failed.set(true); } }
  }
}
