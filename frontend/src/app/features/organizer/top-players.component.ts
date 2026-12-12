import { Rating10Pipe } from '../../core/rating.pipe';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { ATTRIBUTES, Attribute, Benchmark, PublicPlayer } from '../../core/models';
import { SheetDirective } from '../../core/popup.service';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkillBarComponent } from '../../shared/ui/skill-bar.component';

/**
 * Organizer: the best player of each skill and where he stands. That is the marker voters see on the
 * rating bars. Pick the player, drag the bar. A skill left alone uses whoever is highest right now.
 */
@Component({
  selector: 'app-top-players',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Rating10Pipe, TPipe, AvatarComponent, IconComponent, SkillBarComponent, SheetDirective],
  template: `
    @if (data(); as d) {
      <div class="card card-pad">
        <p class="hint !mt-0 mb-2">{{ 'top.hint' | t }}</p>
        @for (a of attrs; track a; let i = $index) {
          @let b = d[a];
          <div class="top-row" [class.saved]="saved() === a">
            <div class="flex items-center gap-2">
              <span class="min-w-0 flex-1 text-sm font-black">{{ ('attr.' + a) | t }}</span>
              @if (b.auto) { <span class="chip !py-0 text-[10px]">{{ 'top.auto' | t }}</span> }
              @if (saved() === a) { <span class="chip chip-primary pop !py-0 text-[10px]">✓ {{ 'top.saved' | t }}</span> }
            </div>
            <div class="mt-1 flex items-center gap-2">
              <button type="button" class="top-pick" (click)="picking.set(a)">
                @if (b.player; as p) { <app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="1.9" /><span class="min-w-0 flex-1 truncate font-bold">{{ p.name }}</span> }
                @else { <span class="muted">{{ 'top.none' | t }}</span> }
                <app-icon name="edit" [size]="14" class="muted" />
              </button>
              <span class="num w-8 text-end text-lg font-black">{{ b.value | r10 }}</span>
            </div>
            <app-skill-bar [value]="b.value" (valueChange)="setValue(a, $event)" [label]="('attr.' + a) | t" [index]="i" />
          </div>
        }
      </div>
    } @else { <div class="skeleton h-64"></div> }

    @if (picking(); as a) {
      <div class="sheet-backdrop" appSheet (dismiss)="picking.set(null)" (click)="picking.set(null)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>
          <h2 class="mb-3 text-lg font-black">{{ 'top.pick' | t: { skill: (('attr.' + a) | t) } }}</h2>
          <div class="stagger flex max-h-[55dvh] flex-col gap-1 overflow-y-auto">
            @for (p of squad(); track p._id) {
              <button type="button" class="row-link !py-2 text-start" (click)="choose(a, p)">
                <app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="2.25" />
                <span class="min-w-0 flex-1 truncate font-bold">{{ p.name }}</span>
                @if (data()?.[a]?.player?._id === p._id) { <app-icon name="check" class="gold" /> }
              </button>
            }
          </div>
        </div>
      </div>
    }`
})
export class TopPlayersComponent implements OnInit {
  private api = inject(Api);
  private ui = inject(Ui);
  private i18n = inject(I18n);
  readonly attrs = ATTRIBUTES;
  data = signal<Record<Attribute, Benchmark> | null>(null);
  squad = signal<PublicPlayer[]>([]);
  picking = signal<Attribute | null>(null);
  saved = signal<Attribute | null>(null);
  private timers = new Map<Attribute, ReturnType<typeof setTimeout>>();

  async ngOnInit() {
    try {
      const [b, players] = await Promise.all([this.api.benchmarks(), this.api.players()]);
      this.data.set(b);
      this.squad.set([...players].sort((x, y) => x.name.localeCompare(y.name)));
    } catch (err) { this.ui.error(err); }
  }

  /** Dragging a bar saves a moment after you let go, so it isn't sent at every pixel. */
  setValue(a: Attribute, value: number) {
    this.data.update(d => d && { ...d, [a]: { ...d[a], value } });
    clearTimeout(this.timers.get(a));
    this.timers.set(a, setTimeout(() => this.save(a), 700));
  }

  async choose(a: Attribute, p: PublicPlayer) {
    this.picking.set(null);
    const cur = this.data()?.[a];
    if (!cur) return;
    this.data.update(d => d && { ...d, [a]: { ...d[a], player: { _id: p._id, name: p.name, avatarUrl: p.avatarUrl }, auto: false } });
    await this.save(a);
  }

  private async save(a: Attribute) {
    const b = this.data()?.[a];
    if (!b?.player) { this.ui.toast(this.i18n.t('top.needPlayer'), 'error'); return; }
    try {
      const fresh = await this.api.setBenchmark(a, b.player._id, b.value);
      this.data.set(fresh);
      this.saved.set(a);
      this.ui.haptic(8);
      setTimeout(() => this.saved() === a && this.saved.set(null), 1800);
    } catch (err) { this.ui.error(err); }
  }
}
