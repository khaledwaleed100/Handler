import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { FIGURE_FIELDS, FIGURE_OPTIONS, Figure, FigureField, SWATCH_FIELDS, swatchColour } from '../../core/avatar/figure-options';
import { figureFromId } from '../../core/avatar/generated-figure';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Ui } from '../../core/ui.service';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { FigureLiveComponent } from '../../shared/ui/figure-live.component';
import { IconComponent } from '../../shared/ui/icon.component';

/** What the editor offers, in order: each choice, whether it is shown as colour dots, and its options. */
export const EDITOR_GROUPS = FIGURE_FIELDS.map(field => ({ field, swatch: SWATCH_FIELDS.includes(field), values: FIGURE_OPTIONS[field] as readonly string[] }));

/** True when two avatars are the same choices. */
export const sameFigure = (a: Figure | null | undefined, b: Figure | null | undefined) =>
  !!a && !!b && FIGURE_FIELDS.every(k => a[k] === b[k]);

/**
 * Make your 3D avatar: a live preview you can turn with a finger, and a choice for each part.
 * It starts from your saved avatar, or the one made for you from your id, and only a Save changes it.
 * "Show me as" picks whether your card shows the avatar or your photo.
 */
@Component({
  selector: 'app-avatar-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, FigureLiveComponent, AvatarComponent, IconComponent],
  template: `
    @if (me(); as p) {
      <div class="card avatar-stage">
        <app-figure-live #live [figure]="draft()" [label]="'avatar.title' | t">
          <app-avatar [url]="p.avatarUrl" [name]="p.name" [size]="8" />
        </app-figure-live>
        <button type="button" class="avatar-play" [attr.aria-label]="'avatar.play' | t" [title]="'avatar.play' | t" (click)="live.play()"><app-icon name="play" [size]="18" /></button>
        <p class="avatar-drag">{{ 'avatar.drag' | t }}</p>
      </div>

      <div class="card card-pad mt-3">
        @for (g of groups; track g.field) {
          <div class="mb-4 last:mb-0">
            <div class="mb-2 text-xs font-black uppercase tracking-wide muted">{{ 'avatar.' + g.field | t }}</div>
            <div class="flex flex-wrap gap-2" role="radiogroup" [attr.aria-label]="'avatar.' + g.field | t">
              @for (v of g.values; track v) {
                @if (g.swatch) {
                  <button type="button" class="swatch" role="radio" [class.on]="draft()[g.field] === v" [attr.aria-checked]="draft()[g.field] === v"
                          [style.background]="colour(g.field, v)" [attr.aria-label]="label(g.field, v)" [title]="label(g.field, v)" (click)="pick(g.field, v)"></button>
                } @else {
                  <button type="button" class="chip avatar-chip" role="radio" [class.chip-primary]="draft()[g.field] === v" [attr.aria-checked]="draft()[g.field] === v" (click)="pick(g.field, v)">{{ label(g.field, v) }}</button>
                }
              }
            </div>
          </div>
        }
      </div>

      <div class="mt-3 grid grid-cols-2 gap-2">
        <button type="button" class="btn btn-ghost" [disabled]="busy()" (click)="shuffle()"><app-icon name="shuffle" [size]="18" /> {{ 'avatar.random' | t }}</button>
        <button type="button" class="btn btn-primary" [disabled]="busy() || !dirty()" (click)="save()">{{ 'app.save' | t }}</button>
      </div>

      <div class="card card-pad mt-3">
        <div class="mb-2 text-xs font-black uppercase tracking-wide muted">{{ 'avatar.showAs' | t }}</div>
        <div class="seg" role="radiogroup" [attr.aria-label]="'avatar.showAs' | t">
          <button type="button" role="radio" [class.on]="showFigure() && hasSaved()" [attr.aria-checked]="showFigure() && hasSaved()" [disabled]="busy() || !hasSaved()" (click)="showAs(true)">{{ 'avatar.asAvatar' | t }}</button>
          <button type="button" role="radio" [class.on]="!showFigure() || !hasSaved()" [attr.aria-checked]="!showFigure() || !hasSaved()" [disabled]="busy()" (click)="showAs(false)">{{ 'avatar.asPhoto' | t }}</button>
        </div>
        <p class="hint">{{ (hasSaved() ? 'avatar.showHint' : 'avatar.saveFirst') | t }}</p>
        @if (hasSaved()) {
          <button type="button" class="btn btn-sm btn-ghost btn-block mt-2" [disabled]="busy()" (click)="remove()"><app-icon name="trash" [size]="16" /> {{ 'avatar.remove' | t }}</button>
        }
      </div>
    }`
})
export class AvatarEditorComponent {
  private api = inject(Api);
  private auth = inject(AuthService);
  private ui = inject(Ui);
  private i18n = inject(I18n);

  readonly groups = EDITOR_GROUPS;
  me = computed(() => this.auth.player());
  busy = signal(false);

  /** Your saved avatar, if you made one. */
  private saved = computed(() => this.me()?.myFigure ?? null);
  hasSaved = computed(() => !!this.saved());
  showFigure = computed(() => this.me()?.showFigure !== false);

  /** What the preview shows. It starts from your avatar, or the one made for you from your id. */
  private edited = signal<Figure | null>(null);
  draft = computed<Figure>(() => this.edited() ?? this.saved() ?? figureFromId(this.me()?._id ?? 'new'));
  dirty = computed(() => !this.hasSaved() || !sameFigure(this.draft(), this.saved()));

  colour = (field: FigureField, value: string) => swatchColour(field, value);
  label = (field: FigureField, value: string) => this.i18n.t(`avatar.opt.${field}.${value}`);

  pick(field: FigureField, value: string) {
    this.edited.set({ ...this.draft(), [field]: value } as Figure);
    this.ui.haptic(6);
  }

  shuffle() {
    this.edited.set(figureFromId(`${Date.now()}-${Math.random()}`));
    this.ui.haptic(10);
  }

  async save() {
    await this.run(async () => {
      const me = await this.api.setFigure({ figure: this.draft() });
      this.auth.applyMe(me);
      this.edited.set(null);
      this.ui.toast(this.i18n.t('app.saved'));
    });
  }

  async showAs(avatar: boolean) {
    if (avatar === (this.showFigure() && this.hasSaved())) return;
    await this.run(async () => {
      this.auth.applyMe(await this.api.setFigure({ show: avatar }));
      this.ui.toast(this.i18n.t('app.saved'));
    });
  }

  async remove() {
    const ok = await this.ui.confirm({ title: this.i18n.t('avatar.removeTitle'), body: this.i18n.t('avatar.removeBody'), confirm: this.i18n.t('avatar.remove'), danger: true });
    if (!ok) return;
    await this.run(async () => {
      this.auth.applyMe(await this.api.setFigure({ figure: null }));
      this.edited.set(null);
    });
  }

  private async run(work: () => Promise<void>) {
    this.busy.set(true);
    try { await work(); } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }
}
