import type { WritableSignal } from '@angular/core';
import type { Router } from '@angular/router';
import type { Ui } from './ui.service';
import { Match } from './models';

const pad = (n: number) => String(n).padStart(2, '0');
const icsDate = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

/** Link that opens Google Calendar with the match pre-filled (90 min). The player just taps Save. */
export const googleCalendarLink = (match: Pick<Match, '_id' | 'place' | 'kickoff' | 'mapUrl'>, title: string) => {
  const start = new Date(match.kickoff);
  const end = new Date(start.getTime() + 90 * 60000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${icsDate(start)}/${icsDate(end)}`,
    location: match.place,
    details: [match.mapUrl, `${location.origin}/matches/${match._id}`].filter(Boolean).join('\n')
  });
  return `https://calendar.google.com/calendar/render?${params}`;
};

/** Only paths inside this app are followed after signing in. */
export const safeReturnUrl = (url: string | undefined | null) => (url && url.startsWith('/') && !url.startsWith('//') ? url : '/home');

/** Google Maps search link when the organizer didn't paste one. */
export const mapLink = (match: Pick<Match, 'place' | 'mapUrl'>) =>
  match.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(match.place)}`;

/** WhatsApp chat link for a phone number. */
export const whatsappLink = (phone: string) => `https://wa.me/${phone.replace(/[^\d]/g, '').replace(/^0/, '20')}`;

/** Local date + time inputs → ISO string. */
export const toIso = (date: string, time: string) => new Date(`${date}T${time}`).toISOString();

export const todayInput = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** A player's own name, for anything shared with other people (not your private nickname). */
export const publicName = (p: { name: string; realName?: string }) => p.realName ?? p.name;

/** Back to where you came from; for a page opened straight from a link, to `fallback`. */
export const goBack = (router: Router, fallback: string) => {
  const before = (history.state as { navigationId?: number } | null)?.navigationId ?? 1;
  if (before > 1) history.back();
  else router.navigate([fallback]);
};

/** Runs one job at a time for a screen: a second tap while the first is still sending does nothing; errors are shown. */
export const oneAtATime = (busy: WritableSignal<boolean>, ui: Ui) => async (work: () => Promise<unknown>) => {
  if (busy()) return;
  busy.set(true);
  try { await work(); } catch (err) { ui.error(err); } finally { busy.set(false); }
};
