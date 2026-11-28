import { Injectable, inject, signal } from '@angular/core';
import { Api } from './api.service';
import { AuthService } from './auth.service';

/**
 * Links the organizer sends to the group. They carry the invite code, so someone new
 * can create their player (all sign-up steps) and land on the match or vote.
 */
@Injectable({ providedIn: 'root' })
export class ShareLinks {
  private api = inject(Api);
  private auth = inject(AuthService);
  private code = signal<string | null>(null);

  /** Call when an organizer screen opens: the share button must not wait for the network. */
  load() {
    if (this.auth.isOrganizer()) this.api.invite().then(r => this.code.set(r.inviteCode)).catch(() => {});
  }

  url(path: string): string {
    const link = new URL(path, location.origin);
    const code = this.code();
    if (code) link.searchParams.set('invite', code);
    return link.toString();
  }
}
