import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { GroupSettings, MemberView, OrganizerOverview } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { whatsappLink } from '../../core/util';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { LiveService } from '../../core/services/live.service';

const REPLIES_SEEN = 'repliesSeen';
const lastSeenReplies = () => {
  try { return Number(localStorage.getItem(REPLIES_SEEN)) || 0; } catch { return 0; }
};

@Component({
  selector: 'app-organizer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, FormsModule, RouterLink, TPipe, AvatarComponent, IconComponent, SkeletonComponent, PagerComponent, InfoButtonComponent],
  templateUrl: './organizer.page.html'
})
export class OrganizerPage implements OnInit, OnDestroy {
  private api = inject(Api);
  ui = inject(Ui);
  i18n = inject(I18n);

  data = signal<OrganizerOverview | null>(null);
  settings: Partial<GroupSettings> = {};
  open = signal<string | null>(null);
  busy = signal(false);

  inviteLink = computed(() => (this.data() ? `${location.origin}/join/${this.data()!.settings.inviteCode}` : ''));
  /** Starred players first; the name order from the server is kept inside each group. */
  members = computed(() => [...(this.data()?.members ?? [])].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite)));
  // Replies: the ones that arrived since this phone last opened the page are marked new.
  private readonly seenAt = lastSeenReplies();
  replies = new Paged(() => this.data()?.replies ?? []);
  memberPages = new Paged(() => this.members());
  feedback = new Paged(() => this.data()?.feedback ?? []);
  placeLabel = (s: 'in' | 'out' | 'waitlist') => (s === 'waitlist' ? 'match.waitlist' : 'home.' + s);
  newReplies = computed(() => (this.data()?.replies ?? []).filter(r => this.isNewReply(r.at)).length);
  isNewReply = (at: string) => this.time(at) > this.seenAt;
  time = (iso: string) => new Date(iso).getTime();
  get now() { return Date.now(); }
  memberName = (id: string) => this.data()?.members.find(m => m._id === id)?.name ?? this.i18n.t('card.formerPlayer');
  wa = whatsappLink;

  /** "Active 2h ago" / "Not active yet". */
  activeLabel(iso: string | null) {
    return iso ? this.i18n.t('org.lastSeen', { t: this.i18n.duration(Date.now() - new Date(iso).getTime()) }) : this.i18n.t('org.neverSeen');
  }

  statTiles = computed(() => {
    const s = this.data()?.stats;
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
    inject(LiveService).on(['matches', 'players', 'group', 'polls'], () => this.load(true));
  }

  async ngOnInit() {
    await this.load();
  }

  ngOnDestroy() {
    try { localStorage.setItem(REPLIES_SEEN, String(Date.now())); } catch { /* storage blocked */ }
  }

  /** keepForm: a live refresh mustn't wipe settings you're typing. */
  async load(keepForm = false) {
    const saved = this.api.cached.overview();
    if (this.api.showNow(saved)) {
      this.data.set(saved.data);
      this.settings = { ...saved.data.settings };
    }
    try {
      const d = await this.api.overview();
      this.data.set(d);
      if (!keepForm) this.settings = { ...d.settings };
    } catch (err) {
      this.ui.error(err);
    }
  }

  // Invite
  copyInvite() { this.ui.copy(this.inviteLink()); }
  shareInvite() { this.ui.share(this.i18n.t('org.inviteMessage', { link: this.inviteLink() })); }
  async resetInvite() {
    if (!(await this.ui.confirm({ title: this.i18n.t('org.resetInvite'), body: this.i18n.t('org.resetConfirm'), confirm: this.i18n.t('org.resetInvite'), danger: true }))) return;
    try {
      const s = await this.api.resetInvite();
      this.data.update(d => (d ? { ...d, settings: s } : d));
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
      this.data.update(d => (d ? { ...d, settings: s } : d));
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
      this.data.update(d => (d ? { ...d, disputes: d.disputes.filter(x => !(x.matchId === matchId && x.playerId === playerId)) } : d));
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
      this.data.update(d => (d ? { ...d, members: d.members.map(x => (x._id === m._id ? { ...updated, usage: x.usage, favorite: x.favorite } : x)) } : d));
      this.ui.toast(this.i18n.t('app.saved'));
    } catch (err) { this.ui.error(err); } finally { this.busy.set(false); }
  }

  async toggleFavorite(m: MemberView) {
    const favorite = !m.favorite;
    this.ui.haptic();
    const apply = (value: boolean) => this.data.update(d => (d ? { ...d, members: d.members.map(x => (x._id === m._id ? { ...x, favorite: value } : x)) } : d));
    apply(favorite);
    try { await this.api.setFavorite(m._id, favorite); } catch (err) { apply(!favorite); this.ui.error(err); }
  }

  async remove(m: MemberView) {
    const ok = await this.ui.confirm({ title: this.i18n.t('org.removeMember'), body: this.i18n.t('org.removeConfirm', { name: m.name }), confirm: this.i18n.t('match.remove'), danger: true });
    if (!ok) return;
    try {
      await this.api.removeMember(m._id);
      this.data.update(d => (d ? { ...d, members: d.members.filter(x => x._id !== m._id) } : d));
    } catch (err) { this.ui.error(err); }
  }
}
