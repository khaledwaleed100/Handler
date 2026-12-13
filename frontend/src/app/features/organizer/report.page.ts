import { Rating10Pipe, rating10 } from '../../core/rating.pipe';
import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { PlayerReport, ReportEntry } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';

/** Organizer only: why a player's rating went up or down, match by match. Printable as a PDF. */
/** Under this (rating points, 10 = 1.0) a change or a rounding gap is too small to mention: it rounds to 0.00. */
const TINY = 0.05;

/**
 * What one match did to the rating, exactly (the sum of its parts), against the change the screen shows,
 * which is rounded to a whole point at both ends. `rounded` says the two differ enough to be worth explaining.
 */
export function matchTotals(e: ReportEntry) {
  if (!e.effects || e.from == null || e.to == null) return null;
  const total = e.effects.result + e.effects.skills + e.effects.attendance + e.effects.adjustment;
  const shown = e.to - e.from;
  return { total, shown, rounded: !e.limited && Math.abs(shown - total) >= TINY };
}

@Component({
  selector: 'app-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Rating10Pipe, NgClass, RouterLink, TPipe, AvatarComponent, IconComponent, SkeletonComponent, PagerComponent, InfoButtonComponent],
  template: `
    <div class="page report">
      <header class="no-print mb-4 flex items-center gap-2">
        <a routerLink="/organizer" class="icon-btn" [attr.aria-label]="'app.back' | t"><app-icon name="back" /></a>
        <h1 class="page-title min-w-0 flex-1">{{ 'report.title' | t }}</h1>
        <app-info topic="report" />
        <button class="btn btn-sm btn-primary" [disabled]="!report()" (click)="print()" [attr.aria-label]="'report.pdf' | t"><app-icon name="download" [size]="18" /><span class="max-[379px]:hidden"> {{ 'report.pdf' | t }}</span></button>
      </header>

      @if (report(); as r) {
        <div class="card card-pad flex items-center gap-3">
          <app-avatar [url]="r.player.avatarUrl" [name]="r.player.name" [size]="3.5" />
          <div class="min-w-0 flex-1">
            <div class="line-clamp-2 break-words text-xl font-black leading-tight">{{ r.player.name }}</div>
            <div class="text-sm muted">{{ 'report.level' | t: { n: r.player.level } }}@if (r.player.lockedLevel) { 🔒 }</div>
            <div class="text-xs muted">{{ 'report.record' | t: { m: r.player.stats.matches, w: r.player.stats.wins, d: r.player.stats.draws, l: r.player.stats.losses } }}</div>
          </div>
          <div class="text-3xl font-black num">{{ r.player.overall | r10 }}</div>
        </div>
        @let sum = totals(r);
        <div class="mt-3 grid grid-cols-3 gap-2 text-center">
          <div class="card p-3"><div class="display text-3xl num">{{ sum.matches }}</div><div class="text-[11px] muted">{{ 'report.sumMatches' | t }}</div></div>
          <div class="card p-3"><div class="display text-3xl num" dir="ltr">{{ sum.change >= 0 ? '+' : '−' }}{{ abs(sum.change) | r10 }}</div><div class="text-[11px] muted">{{ 'report.sumChange' | t }}</div></div>
          <div class="card p-3"><div class="display text-3xl num">{{ sum.softened }}</div><div class="text-[11px] muted">{{ 'report.sumSoftened' | t }}</div></div>
        </div>
        <p class="hint">{{ 'report.about' | t }} {{ 'report.made' | t: { date: today } }}</p>

        <div class="mt-3 flex flex-col gap-2">
          @for (e of r.entries; track $index) {
            <!-- Every line is there for the PDF; the screen shows one page of them. -->
            <article class="card card-pad" [class.off-page]="!pager.items().includes(e)">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="truncate font-bold">{{ e.kind === 'level' ? ('report.youSet' | t: { n: e.level! }) : e.place }}</div>
                  <div class="text-xs muted">{{ i18n.date(e.at, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }}</div>
                </div>
                @if (e.from !== undefined) {
                  <span class="chip num" [ngClass]="e.to! > e.from ? 'chip-primary' : e.to! < e.from ? 'chip-danger' : ''" dir="ltr">
                    {{ e.from | r10 }} → {{ e.to | r10 }} {{ e.to! > e.from ? '▲' : e.to! < e.from ? '▼' : '=' }}
                  </span>
                }
              </div>
              <ul class="mt-2 list-disc ps-5 text-sm">
                @for (line of reasons(e); track $index) { <li>{{ line }}</li> }
              </ul>
            </article>
          } @empty {
            <p class="card card-pad text-center muted">{{ 'report.empty' | t }}</p>
          }
        </div>
        <app-pager [page]="pager.page()" [pages]="pager.pages()" (go)="pager.go($event)" />
      } @else {
        <app-skeleton kind="rows" [count]="5" />
      }
    </div>`
})
export class ReportPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  i18n = inject(I18n);
  id = input.required<string>();
  report = signal<PlayerReport | null>(null);
  pager = new Paged(() => this.report()?.entries ?? []);
  readonly today = this.i18n.date(new Date(), { day: 'numeric', month: 'long', year: 'numeric' });

  async ngOnInit() {
    try { this.report.set(await this.api.report(this.id())); } catch (err) { this.ui.error(err); }
  }

  print() { window.print(); }

  readonly abs = Math.abs;
  /** Recorded matches, how far the rating moved over them, and how many votes were softened. */
  totals(r: PlayerReport) {
    const matches = r.entries.filter(e => e.kind === 'match');
    return {
      matches: matches.length,
      change: matches.reduce((t, e) => t + (e.to! - e.from!), 0),
      softened: matches.reduce((t, e) => t + (e.peer?.softened || 0), 0)
    };
  }

  /** Plain sentences explaining one entry. */
  reasons(e: ReportEntry): string[] {
    const t = (key: string, params?: Record<string, string | number>) => this.i18n.t('report.' + key, params);
    if (e.kind === 'level') return [t('levelWhy')];
    const lines = [t('result' + e.result, { score: e.score! })];
    if (e.goals) lines.push(t('goals', { n: e.goals }));
    if (e.mvp) lines.push(t('mvp'));
    if (e.kind === 'earlier') return [...lines, t('earlier')];
    const effects = e.effects ?? { result: e.resultEffect ?? 0, skills: 0, attendance: 0, adjustment: 0 };
    // Anything that rounds to 0.00 on the 0-10 scale isn't worth a line.
    const worth = (n: number) => Math.abs(n) >= 0.05;
    const moved = (key: string, n: number) => lines.push(t(key + (n > 0 ? 'Up' : 'Down'), { n: rating10(Math.abs(n), 2) }));
    if (worth(effects.result)) moved('result', effects.result);
    if (e.peer?.changes.length) {
      for (const c of e.peer.changes) {
        lines.push(t(c.from === null ? 'peerNew' : c.to > c.from ? 'peerUp' : 'peerDown',
          { skill: this.i18n.t('attr.' + c.skill), from: rating10(c.from ?? 0), to: rating10(c.to), n: e.peer.raters }));
      }
    } else {
      lines.push(t('peerNone'));
    }
    if (worth(effects.skills)) moved('skills', effects.skills);
    if (e.peer?.softened) lines.push(t('softened', { n: e.peer.softened }));
    if (worth(effects.attendance)) moved('attendance', effects.attendance);
    if (worth(effects.adjustment)) moved('adjustment', effects.adjustment);
    if (e.limited) lines.push(t('capped'));
    const totals = matchTotals(e);
    if (totals) {
      lines.push(Math.abs(totals.total) < TINY ? t('totalNone') : t(totals.total > 0 ? 'totalUp' : 'totalDown', { n: rating10(Math.abs(totals.total), 2) }));
      if (totals.rounded) lines.push(t('rounded', { from: rating10(e.from!), to: rating10(e.to!) }));
    }
    lines.push(t('notCarried'));
    return lines;
  }
}
