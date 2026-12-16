import { RatingBoxComponent } from '../../shared/ui/rating-box.component';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { POSITIONS, Position, PublicPlayer } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { PlayerCardComponent } from '../../shared/ui/player-card.component';
import { SavedNoteComponent } from '../../shared/ui/saved-note.component';
import { LiveService } from '../../core/services/live.service';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { PullToRefreshDirective } from '../../shared/ui/pull-to-refresh.directive';

const readGrid = () => { try { return localStorage.getItem('squad:grid') === '1'; } catch { return false; } };

@Component({
  selector: 'app-squad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RatingBoxComponent, AvatarComponent, FormsModule, RouterLink, TPipe, PlayerCardComponent, SavedNoteComponent, SkeletonComponent, PullToRefreshDirective, PagerComponent, InfoButtonComponent, IconComponent],
  template: `
    <div class="page page-wide" [pullToRefresh]="reload">
      <header class="mb-4 flex items-center gap-2">
        <h1 class="page-title min-w-0 flex-1">{{ 'squad.title' | t }} <span class="muted text-lg">{{ players().length || '' }}</span></h1>
        <app-info topic="squad" />
        <a routerLink="/squad/awards" class="btn btn-sm btn-soft"><app-icon name="trophy" [size]="16" /> {{ 'awards.title' | t }}</a>
      </header>

      <app-saved-note [at]="savedAt()" />
      <input class="input mb-3" type="search" [placeholder]="'squad.search' | t" [ngModel]="query()" (ngModelChange)="query.set($event)" />

      <div class="seg mb-2">
        <button [class.on]="pos() === null" (click)="pos.set(null)">{{ 'squad.all' | t }}</button>
        @for (p of positions; track p) {
          <button [class.on]="pos() === p" (click)="pos.set(p)">{{ ('pos.short_' + p) | t }}</button>
        }
      </div>
      <div class="mb-4 flex flex-wrap items-center gap-1.5">
        @for (s of sorts(); track s.key) {
          <button class="chip" [class.chip-primary]="order() === s.key" (click)="sort.set(s.key)">{{ s.label | t }}</button>
        }
        <!-- Shows the view you'd switch to. -->
        <button type="button" class="chip ms-auto" (click)="toggleGrid()" [attr.aria-label]="(grid() ? 'squad.asList' : 'squad.asGrid') | t" [title]="(grid() ? 'squad.asList' : 'squad.asGrid') | t">
          <app-icon [name]="grid() ? 'list' : 'grid'" [size]="18" />
        </button>
      </div>

      @if (failed() && !players().length) {
        <app-skeleton [failed]="true" (retry)="load()" />
      } @else if (loading() && !players().length) {
        <app-skeleton kind="rows" [count]="6" />
      } @else if (grid()) {
        <div class="stagger grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          @for (p of gridPager.items(); track p._id) {
            <a [routerLink]="['/squad', p._id]" class="card flex flex-col items-center gap-1 p-2 text-center">
              <app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="3.25" />
              <span class="line-clamp-2 break-words text-xs font-bold leading-tight">{{ p.name }}</span>
              <app-rating [value]="p.overall" />
            </a>
          } @empty {
            <p class="col-span-full py-6 text-center muted">{{ 'squad.empty' | t }}</p>
          }
        </div>
        <app-pager [page]="gridPager.page()" [pages]="gridPager.pages()" (go)="gridPager.go($event)" />
      } @else {
        <div class="stagger card px-4">
          @for (p of pager.items(); track p._id) {
            <a [routerLink]="['/squad', p._id]" class="block" [class.divider]="!$first">
              <app-player-card [player]="p" />
            </a>
          } @empty {
            <p class="py-6 text-center muted">{{ 'squad.empty' | t }}</p>
          }
        </div>
        <app-pager [page]="pager.page()" [pages]="pager.pages()" (go)="pager.go($event)" />
      }
    </div>`
})
export class SquadPage implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  readonly positions = POSITIONS;
  private readonly allSorts = [
    { key: 'overall' as const, label: 'squad.sortOverall' },
    { key: 'goals' as const, label: 'squad.sortGoals' },
    { key: 'name' as const, label: 'squad.sortName' }
  ];

  players = signal<PublicPlayer[]>([]);
  loading = signal(true);
  savedAt = signal<number | null>(null);
  failed = signal(false);
  query = signal('');
  pos = signal<Position | null>(null);
  sort = signal<'overall' | 'goals' | 'name' | null>(null);
  grid = signal(readGrid());
  toggleGrid() {
    this.grid.set(!this.grid());
    try { localStorage.setItem('squad:grid', this.grid() ? '1' : ''); } catch { /* storage blocked */ }
  }
  private hasNumbers = computed(() => this.players().some(p => p.overall !== undefined));
  /** Names by default; the organizer starts with the rating. */
  order = computed(() => this.sort() ?? (this.hasNumbers() ? 'overall' : 'name'));
  sorts = computed(() => this.allSorts.filter(s => s.key !== 'overall' || this.hasNumbers()));

  shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.players().filter(p => (!this.pos() || p.position === this.pos()) && (!q || p.name.toLowerCase().includes(q)));
    const by = this.order();
    return [...list].sort((a, b) =>
      by === 'name' ? a.name.localeCompare(b.name) : by === 'goals' ? b.stats.goals - a.stats.goals || a.name.localeCompare(b.name) : (b.overall ?? 0) - (a.overall ?? 0));
  });

  pager = new Paged(() => this.shown());
  /** The grid's cards are small: 30 keeps a whole squad on one page, in full rows at 3 and 6 across. */
  gridPager = new Paged(() => this.shown(), 30);

  readonly reload = () => this.load();

  constructor() {
    inject(LiveService).on(['players', 'matches', 'group'], () => this.load());
  }

  ngOnInit() {
    this.load();
  }

  async load() {
    const saved = this.api.cached.players();
    if (this.api.showNow(saved)) this.players.set(saved.data);
    this.failed.set(false);
    try {
      this.players.set(await this.api.players());
    } catch (err) {
      if (saved) { this.players.set(saved.data); this.savedAt.set(saved.at); } else { this.ui.error(err); this.failed.set(true); }
    } finally {
      this.loading.set(false);
    }
  }
}
