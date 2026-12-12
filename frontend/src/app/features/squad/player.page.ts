import { MeTilesComponent } from '../../shared/ui/me-tiles.component';
import { FormChartComponent } from '../../shared/ui/form-chart.component';
import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { PlayerProfile, PublicPlayer } from '../../core/models';
import { AuthService } from '../../core/auth.service';
import { Ui } from '../../core/ui.service';
import { PlayerCardComponent } from '../../shared/ui/player-card.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { LiveService } from '../../core/services/live.service';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

@Component({
  selector: 'app-player',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MeTilesComponent, FormChartComponent, NgClass, RouterLink, TPipe, PlayerCardComponent, IconComponent, SkeletonComponent, PagerComponent, InfoButtonComponent],
  template: `
    <div class="page">
      <header class="mb-4 flex items-center gap-2">
        <a routerLink="/squad" class="icon-btn" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <span class="flex-1"></span>
        <app-info topic="player" />
      </header>
      @if (profile(); as pr) {
        <app-player-card [player]="pr.player" variant="full" [collapsible]="true" class="rise block" />
        @if (pr.player._id === auth.player()?._id) { <app-me-tiles class="mt-4" /> }
        @if (pr.player._id !== auth.player()?._id) {
          <div class="mt-3 flex gap-2">
            <button class="btn btn-soft flex-1" (click)="nickname(pr.player)">✏️ {{ (pr.player.realName ? 'squad.editNickname' : 'squad.addNickname') | t }}</button>
            @if (pr.player.realName) { <button class="btn btn-ghost" (click)="saveNickname(pr.player._id, '')">{{ 'squad.removeNickname' | t }}</button> }
          </div>
          <p class="hint">🔒 {{ 'squad.nicknameHint' | t }}</p>
        }
        <app-form-chart [points]="pr.trend || []" />
        <h2 class="section-title">{{ 'squad.recent' | t }}</h2>
        <div class="card">
          @for (r of recent.items(); track r.matchId) {
            <a class="row-link" [routerLink]="['/matches', r.matchId]">
              <span class="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-black text-white"
                    [ngClass]="r.result === 'W' ? 'bg-emerald-500' : r.result === 'D' ? 'bg-slate-400' : 'bg-rose-500'">{{ r.result }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ r.place }}</span>
                <span class="text-xs muted">{{ i18n.date(r.kickoff, { day: 'numeric', month: 'short' }) }}</span>
              </span>
              <span class="shrink-0 whitespace-nowrap text-sm font-bold num">
                @if (r.mvp) { 👑 }
                @if (r.goals) { ⚽{{ r.goals }} }
              </span>
              <span class="min-w-[3.25rem] shrink-0 whitespace-nowrap text-end font-black num" dir="ltr">{{ r.score }}</span>
            </a>
          } @empty {
            <p class="card-pad text-center text-sm muted">{{ 'squad.noRecent' | t }}</p>
          }
          <app-pager [page]="recent.page()" [pages]="recent.pages()" (go)="recent.go($event)" />
        </div>
      } @else {
        <app-skeleton kind="profile" />
        <div class="skeleton mb-2 mt-6 h-3 w-24"></div>
        <app-skeleton kind="rows" [count]="3" />
      }
    </div>`
})
export class PlayerPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);
  auth = inject(AuthService);
  id = input.required<string>();
  profile = signal<PlayerProfile | null>(null);
  recent = new Paged(() => this.profile()?.recent ?? []);

  constructor() {
    inject(LiveService).on(['players', 'matches', 'group'], () => this.api.player(this.id()).then(p => this.profile.set(p)).catch(() => {}));
  }

  async nickname(p: PublicPlayer) {
    const typed = await this.ui.confirm({
      title: this.i18n.t('squad.addNickname'),
      confirm: this.i18n.t('app.save'),
      input: { label: this.i18n.t('squad.nicknameFor', { name: p.realName ?? p.name }), type: 'text' }
    });
    if (typeof typed === 'string' && typed.trim()) await this.saveNickname(p._id, typed.trim().slice(0, 40));
  }

  async saveNickname(playerId: string, alias: string) {
    try {
      await this.api.setAlias(playerId, alias);
      this.profile.set(await this.api.player(playerId));
      this.ui.toast(this.i18n.t('app.saved'));
    } catch (err) { this.ui.error(err); }
  }

  async ngOnInit() {
    const saved = this.api.cached.player(this.id());
    if (this.api.showNow(saved)) this.profile.set(saved.data);
    try { this.profile.set(await this.api.player(this.id())); } catch (err) { if (saved) this.profile.set(saved.data); else this.ui.error(err); }
  }
}
