import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { errorMessage } from '../../core/http';
import { safeReturnUrl } from '../../core/util';
import { AuthShellComponent } from './auth-shell.component';
import { GoogleButtonComponent } from '../../shared/ui/google-button.component';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, TPipe, AuthShellComponent, GoogleButtonComponent],
  template: `
    <app-auth-shell [title]="'auth.welcome' | t">
      @if (invite(); as code) {
        <div class="card card-pad mb-5 text-center">
          <p class="text-sm font-semibold">{{ 'auth.newHere' | t }}</p>
          <a class="btn btn-primary btn-block mt-3" [routerLink]="['/join', code]" [queryParams]="{ returnUrl: returnUrl() }">{{ 'auth.createPlayer' | t }}</a>
        </div>
      }
      <app-google-button (credential)="onGoogle($event)" />
      <form (ngSubmit)="submit()" class="rise">
        <label class="field" [attr.data-error]="'field.email' | t">
          <span>{{ 'auth.email' | t }}</span>
          <input class="input" type="email" name="email" [(ngModel)]="email" required autocomplete="email" inputmode="email" />
        </label>
        <label class="field" [attr.data-error]="'field.required' | t">
          <span>{{ 'auth.password' | t }}</span>
          <span class="relative block">
            <input class="input !pe-20" [type]="shown() ? 'text' : 'password'" name="password" [(ngModel)]="password" required autocomplete="current-password" />
            <button type="button" class="pw-show" [attr.aria-pressed]="shown()" (click)="shown.set(!shown())">{{ (shown() ? 'auth.hide' : 'auth.show') | t }}</button>
          </span>
        </label>
        @if (error()) { <p class="error-text mb-3">{{ error() }}</p> }
        <button class="btn btn-primary btn-block" [disabled]="busy() || !email() || !password()">
          {{ (busy() ? 'auth.signingIn' : 'auth.signIn') | t }}
        </button>
        <a routerLink="/forgot" class="mt-4 block text-center text-sm font-semibold" style="color: var(--primary-strong)">{{ 'auth.forgot' | t }}</a>
        @if (!invite()) { <p class="mt-6 text-center text-sm muted">{{ 'auth.noAccount' | t }}</p> }
      </form>
    </app-auth-shell>`
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private i18n = inject(I18n);
  returnUrl = input<string>();
  /** Invite code from a shared link. */
  invite = input<string>();

  email = signal('');
  password = signal('');
  shown = signal(false);
  busy = signal(false);
  error = signal('');

  async onGoogle(credential: string) {
    this.busy.set(true);
    this.error.set('');
    try {
      const pending = await this.auth.google(credential, this.invite());
      // A new person from a shared link, or the organizer's own email (no invite needed).
      if (pending) { await this.router.navigate(['/join', this.invite() ?? 'organizer'], { queryParams: { returnUrl: this.returnUrl() } }); return; }
      await this.goHome();
    } catch (err) {
      this.error.set(errorMessage(err, this.i18n.t('app.error')));
    } finally {
      this.busy.set(false);
    }
  }

  private async goHome() {
    await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
  }

  async submit() {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.login(this.email().trim(), this.password());
      await this.goHome();
    } catch (err) {
      this.error.set(errorMessage(err, this.i18n.t('app.error')));
    } finally {
      this.busy.set(false);
    }
  }
}
