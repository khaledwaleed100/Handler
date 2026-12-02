import { Injectable, signal } from '@angular/core';

export type InfoTopic = 'home' | 'matches' | 'match' | 'calendar' | 'squad' | 'player' | 'awards' | 'vote' | 'me' | 'rate' | 'organizer' | 'report';

/** Which explanation is open (shown by InfoSheetComponent at the app root). */
@Injectable({ providedIn: 'root' })
export class InfoService {
  readonly topic = signal<InfoTopic | null>(null);
}
