import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { GroupSettings, MemberView, OrganizerHub, OrganizerOverview, OrganizerSection, OrganizerTab, WeeklySummary } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { whatsappLink } from '../../core/util';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { AnnounceAdminComponent } from './announce.component';
import { TopPlayersComponent } from './top-players.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { LiveService } from '../../core/services/live.service';

const REPLIES_SEEN = 'repliesSeen';
const lastSeenReplies = () => {
  try { return Number(localStorage.getItem(REPLIES_SEEN)) || 0; } catch { return 0; }
};

@Component({
  selector: 'app-organizer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, FormsModule, RouterLink, TPipe, AvatarComponent, IconComponent, SkeletonComponent, PagerComponent, InfoButtonComponent, AnnounceAdminComponent, TopPlayersComponent],
  templateUrl: './organizer.page.html'
})
export class OrganizerPage implements OnInit, OnDestroy {
  private api = inject(Api);
  private router = inject(Router);
  ui = inject(Ui);
  i18n = inject(I18n);

  /** ?tab= and ?week= (from the weekly summary notification). */
  tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  weekParam = input<string | undefined>(undefined, { alias: 'week' });
  /** The hub, or one area of it. The area is in the address (?tab=), so Back returns to the hub. */
  readonly sections = ['hub', 'replies', 'summary', 'players', 'group', 'inbox', 'announce'] as const;
  section = computed<OrganizerSection>(() => (this.sections as readonly string[]).includes(this.tabParam() ?? '') ? this.tabParam() as OrganizerSection : this.tabParam() === 'today' ? 'replies' : 'hub');
  /** Which part of the data a section needs. */
  part = computed<OrganizerTab>(() => ({ hub: 'hub', replies: 'today', summary: 'today', players: 'players', group: 'group', inbox: 'inbox', announce: 'hub' } as const)[this.section()]);
  hub = signal<OrganizerHub | null>(null);
  tiles = computed(() => {
    const h = this.hub();
    if (!h) return [];
    return [
      { key: 'replies', icon: 'bell', value: h.counts.replies, badge: this.newReplies() ? 'org.isNew' : '' },
      { key: 'players', icon: 'users', value: h.counts.members, badge: '' },
      { key: 'summary', icon: 'calendar', value: this.i18n.date(this.lastSaturday(), { day: 'numeric', month: 'short' }), badge: '' },
      { key: 'votes', icon: 'vote', value: h.votes.length ? h.votes.map(v => v.voters).join(' · ') : '–', badge: h.votes.length ? 'poll.openChip' : '', link: '/vote' },
      { key: 'inbox', icon: 'mail', value: h.counts.disputes + h.counts.feedback, badge: h.counts.disputes ? 'org.isNew' : '' },
      { key: 'group', icon: 'settings', value: '›', badge: '' },
      { key: 'ratings', icon: 'eye', value: '›', badge: '', link: '/organizer/ratings' },
      { key: 'announce', icon: 'megaphone', value: '›', badge: '' }
    ];
  });
  /** Everything loaded so far, tab by tab. */
  data = signal<Partial<OrganizerOverview>>({});
  loaded = signal(new Set<OrganizerTab>());
  counts = computed(() => this.data().counts ?? { disputes: 0 });
  settings: Partial<GroupSettings> = {};
  open = signal<string | null>(null);
  busy = signal(false);
  summary = signal<WeeklySummary | null>(null);
  private week = '';

  readonly memberFilters = ['all', 'notifOff', 'emailOff', 'inactive'] as const;
  memberFilter = signal<(typeof this.memberFilters)[number]>('all');
  filterCount = (f: (typeof this.memberFilters)[number]) => (this.data().members ?? []).filter(m => this.passes(m, f)).length;
  private passes(m: MemberView & { usage: { push: boolean; email: boolean; lastActiveAt: string | null } }, f: string) {
    if (f === 'notifOff') return !m.usage.push;
    if (f === 'emailOff') return !m.usage.email;
    if (f === 'inactive') return !m.usage.lastActiveAt || Date.now() - new Date(m.usage.lastActiveAt).getTime() > 30 * 24 * 3600 * 1000;
    return true;
  }

  inviteLink = computed(() => (this.data().settings ? `${location.origin}/join/${this.data().settings!.inviteCode}` : ''));
  /** Most recently active first (the server's order), filtered. */
  members = computed(() => (this.data().members ?? []).filter(m => this.passes(m, this.memberFilter())));
  // Replies: the ones that arrived since this phone last opened the page are marked new.
  private readonly seenAt = lastSeenReplies();
  replies = new Paged(() => this.data().replies ?? []);
  memberPages = new Paged(() => this.members());
  feedback = new Paged(() => this.data().feedback ?? []);
  placeLabel = (s: 'in' | 'out' | 'waitlist') => (s === 'waitlist' ? 'match.waitlist' : 'home.' + s);
  newReplies = computed(() => (this.data().replies ?? []).filter(r => this.isNewReply(r.at)).length);
  isNewReply = (at: string) => this.time(at) > this.seenAt;
  time = (iso: string) => new Date(iso).getTime();
  get now() { return Date.now(); }
  memberName = (id: string) => this.data().names?.[id] ?? this.i18n.t('card.formerPlayer');
  wa = whatsappLink;

  /** "Active now" / "Active 2h ago" / "Not active yet". */
  activeLabel(iso: string | null) {
    if (!iso) return this.i18n.t('org.neverSeen');
    const ago = Date.now() - new Date(iso).getTime();
    return ago < 60000 ? this.i18n.t('org.activeNow') : this.i18n.t('org.lastSeen', { t: this.i18n.duration(ago) });
  }

  statTiles = computed(() => {
    const s = this.data().stats;
    if (!s) return [];
    const of = (n: number) => `${n}/${s.members}`;
    const pc = (n: number | null) => (n === null ? '–' : `${n}%`);
    return [
      { label: 'org.active7', value: of(s.active7) },
      { label: 'org.active30', value: of(s.active30) },
      { label: 'org.pushOn', value: of(s.pushOn) },
      { label: 'org.emailOn', value: of(s.emailOn) },
      { label: 'org.replyRate', value: pc(s.replyRate) },
      { label: 'org.seenRate', value: pc(s.seenRate) },
      { label: 'org.ratingRate', value: pc(s.ratingRate) },
      { label: 'org.pollTurnout', value: pc(s.pollTurnout) },
      { label: 'org.google', value: of(s.google) }
    ];
  });

  constructor() {
    inject(LiveService).on(['matches', 'players', 'group', 'polls'], () => {
      this.load(this.part(), true);
      // The live week updates as matches are played and rated.
      if (this.section() === 'summary' && this.summary()?.live) this.loadSummary(true);
    });
    // Each section loads its part the first time it opens.
    effect(() => {
      const part = this.part();
      untracked(() => { if (!this.loaded().has(part)) this.load(part); });
    });
  }

  ngOnInit() {
    this.week = /^\d{4}-\d{2}-\d{2}$/.test(this.weekParam() || '') ? this.weekParam()! : '';
    this.loadSummary();
  }

  ngOnDestroy() {
    try { localStorage.setItem(REPLIES_SEEN, String(Date.now())); } catch { /* storage blocked */ }
  }

  backToHub() {
    if ((history.state as { navigationId?: number } | null)?.navigationId && history.length > 1) history.back();
    else this.router.navigate(['/organizer']);
  }
  /** The Saturday this week started on (the summary opens on this week so far). */
  private lastSaturday() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 1) % 7));
  }

  /** One tab's part. keepForm: a live refresh mustn't wipe settings you're typing. */
  async load(part: OrganizerTab, keepForm = false) {
    const saved = this.api.cached.overview(part);
    if (this.api.showNow(saved)) this.merge(part, saved.data, keepForm);
    try {
      this.merge(part, await this.api.overview(part), keepForm);
    } catch (err) {
      this.ui.error(err);
    }
  }

  private merge(part: OrganizerTab, d: Partial<OrganizerOverview>, keepForm: boolean) {
    if (part === 'hub') this.hub.set(d as unknown as OrganizerHub);
    this.data.update(cur => ({ ...cur, ...d }));
    if (d.settings && !keepForm) this.settings = { ...d.settings };
    this.loaded.update(set => new Set(set).add(part));
  }

  // Weekly summary
  /** quiet: a live refresh, which keeps the card on screen instead of blanking it. */
  async loadSummary(quiet = false) {
    if (!quiet) this.summary.set(null);
    try {
      const s = await this.api.summary(this.week || undefined);
      this.week = s.week;
      this.summary.set(s);
    } catch (err) { if (!quiet) this.ui.error(err); }
  }
  /** The week before or after the one shown (weeks start on Saturday). */
  moveWeek(by: number) {
    const [y, m, d] = (this.summary()?.week || this.week).split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 7 * by));
    this.week = next.toISOString().slice(0, 10);
    this.loadSummary();
  }
  /** Forward only up to this week. */
  canMoveForward = () => !!this.summary() && !this.summary()!.live;
  weekEnd = (end: string) => new Date(new Date(end).getTime() - 1);
  names = (rows: { name: string }[]) => (rows.length ? rows.map(r => r.name).join(', ') : this.i18n.t('org.sumNobody'));
  lateList = (s: WeeklySummary) => (s.late.length ? s.late.map(l => `${l.name} (${l.minutes})`).join(', ') : this.i18n.t('org.sumNobody'));
  levelList = (rows: { name: string; from: number; to: number }[]) => (rows.length ? rows.map(l => `${l.name} ${l.from}→${l.to}`).join(', ') : this.i18n.t('org.sumNobody'));

  // Invite
  copyInvite() { this.ui.copy(this.inviteLink()); }
  shareInvite() { this.ui.share(this.i18n.t('org.inviteMessage', { link: this.inviteLink() })); }
  async resetInvite() {
    if (!(await this.ui.confirm({ title: this.i18n.t('org.resetInvite'), body: this.i18n.t('org.resetConfirm'), confirm: this.i18n.t('org.resetInvite'), danger: true }))) return;
    try {
      const s = await this.api.resetInvite();
      this.data.update(d => ({ ...d, settings: s }));
    } catch (err) { this.ui.error(err); }
  }

  async saveSettings() {
    this.busy.set(true);
    try {
      const s = await this.api.updateSettings({
        groupName: this.settings.groupName,
        lateGraceMinutes: Number(this.settings.lateGraceMinutes),
        defaultCapacity: Number(this.settings.defaultCapacity),
        ratingWindowHours: Number(this.settings.ratingWindowHours),
        autoReminders: this.settings.autoReminders !== false
      });
      this.data.update(d => ({ ...d, settings: s }));
      this.ui.toast(this.i18n.t('app.saved'));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  async testPush() {
    this.busy.set(true);
    try {
      await this.api.testPush();
      this.ui.toast(this.i18n.t('org.testPushSent'));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  async testEmail() {
    this.busy.set(true);
    try {
      const res = await this.api.testEmail();
      this.ui.toast(this.i18n.t('org.testEmailSent', { to: res.to }), 'ok', 6000);
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  // Disputes
  async decide(matchId: string, playerId: string, decision: 'accept' | 'reject') {
    try {
      await this.api.resolveDispute(matchId, playerId, decision);
      this.data.update(d => ({ ...d, disputes: (d.disputes ?? []).filter(x => !(x.matchId === matchId && x.playerId === playerId)), counts: { disputes: Math.max(0, (d.counts?.disputes ?? 1) - 1) } }));
      this.ui.haptic();
    } catch (err) { this.ui.error(err); }
  }

  // Members
  toggle(m: MemberView) {
    if (this.open() === m._id) { this.open.set(null); return; }
    this.open.set(m._id);
  }

  async setLevel(m: MemberView, level: number | null) {
    this.busy.set(true);
    this.ui.haptic();
    try {
      const updated = await this.api.setLevel(m._id, level);
      this.data.update(d => ({ ...d, members: (d.members ?? []).map(x => (x._id === m._id ? { ...updated, usage: x.usage, favorite: x.favorite } : x)) }));
      this.ui.toast(this.i18n.t('app.saved'));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  async toggleFavorite(m: MemberView) {
    const favorite = !m.favorite;
    this.ui.haptic();
    const apply = (value: boolean) => this.data.update(d => ({ ...d, members: (d.members ?? []).map(x => (x._id === m._id ? { ...x, favorite: value } : x)) }));
    apply(favorite);
    try { await this.api.setFavorite(m._id, favorite); } catch (err) { apply(!favorite); this.ui.error(err); }
  }

  async remove(m: MemberView) {
    const ok = await this.ui.confirm({ title: this.i18n.t('org.removeMember'), body: this.i18n.t('org.removeConfirm', { name: m.name }), confirm: this.i18n.t('match.remove'), danger: true });
    if (!ok) return;
    try {
      await this.api.removeMember(m._id);
      this.data.update(d => ({ ...d, members: (d.members ?? []).filter(x => x._id !== m._id) }));
    } catch (err) { this.ui.error(err); }
  }
}
