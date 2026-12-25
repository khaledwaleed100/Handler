import { EditMatchComponent } from './edit-match.component';
import { ChoiceComponent } from '../../shared/ui/choice.component';
import { firstTime } from '../../core/motion';
import { LineupIntroComponent } from '../../shared/ui/lineup-intro.component';
import { KudosCardComponent } from '../../shared/ui/kudos-card.component';
import { Rating10Pipe } from '../../core/rating.pipe';
import { PagerComponent } from '../../shared/ui/pager.component';
import { Paged } from '../../core/paged';
import { InfoButtonComponent } from '../../shared/ui/info-button.component';
import { goBack, publicName } from '../../core/util';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Attendance, MatchWithPlayers, NotifyKind, PublicPlayer, RsvpStatus, TeamOption } from '../../core/models';
import { Ui } from '../../core/ui.service';
import { RsvpCardComponent } from '../../shared/ui/rsvp-card.component';
import { PitchComponent } from '../../shared/ui/pitch.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { CountUpDirective } from '../../shared/ui/count-up.directive';
import { LiveService } from '../../core/services/live.service';
import { ShareLinks } from '../../core/share-links.service';
import { MvpCardComponent } from '../../shared/ui/mvp-card.component';

type Tab = 'players' | 'teams' | 'checkin' | 'result';

const readPlayersGrid = () => {
  try { return localStorage.getItem('match:grid') === '1'; } catch { return false; }
};

@Component({
  selector: 'app-match',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EditMatchComponent, ChoiceComponent, LineupIntroComponent, KudosCardComponent, Rating10Pipe, NgClass, NgTemplateOutlet, FormsModule, RouterLink, TPipe, RsvpCardComponent, PitchComponent, IconComponent, AvatarComponent, SkeletonComponent, CountUpDirective, MvpCardComponent, PagerComponent, InfoButtonComponent],
  templateUrl: './match.page.html'
})
export class MatchPage implements OnInit {
  private api = inject(Api);
  private router = inject(Router);
  private links = inject(ShareLinks);
  groupName = signal('');
  ui = inject(Ui);
  auth = inject(AuthService);
  i18n = inject(I18n);

  id = input.required<string>();
  /** ?tab=result deep-links into a tab (from Home). */
  tabParam = input<Tab | undefined>(undefined, { alias: 'tab' });

  pitch = viewChild(PitchComponent);

  match = signal<MatchWithPlayers | null>(null);
  loading = signal(true);
  failed = signal(false);
  busy = signal(false);
  tab = signal<Tab>('players');
  /** The edit form is open. */
  editing = signal(false);
  onEdited(m: MatchWithPlayers) {
    this.editing.set(false);
    this.setMatch(m);
  }
  /** The line-up walk-out, while it plays. */
  intro = signal(false);
  /** Who walks out: the two teams, or everyone who's in while there are none. */
  walkout = computed(() => {
    const m = this.match();
    if (!m || m.status === 'cancelled') return null;
    if (m.teamA.length && m.teamB.length) return { a: m.teamA, b: m.teamB };
    return m.rsvp.confirmed.length ? { a: m.rsvp.confirmed, b: [] as string[] } : null;
  });
  /** The players coming, as a list or as small cards. */
  playersGrid = signal(readPlayersGrid());
  togglePlayersGrid() {
    this.playersGrid.set(!this.playersGrid());
    try { localStorage.setItem('match:grid', this.playersGrid() ? '1' : ''); } catch { /* storage blocked */ }
  }
  /** Plays by itself the first time this phone opens a coming match with its teams out. */
  private welcome(m: MatchWithPlayers) {
    if (m.status === 'completed' && firstTime('fulltime:' + m._id)) this.fullTime.set(true);
    // A link straight to one of the organizer's tools (from Home) opens "Manage".
    if (this.tabParam() && this.isOrg()) this.viewTab.set('manage');
    if (m.status !== 'upcoming' || !m.teamsPublished || !m.teamA.length || !m.teamB.length) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const key = 'lineup:' + m._id;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch { return; /* storage blocked: better never than every time */ }
    this.intro.set(true);
  }
  /** A finished match, for members: one of three views. The organizer keeps the full page with his tools. */
  viewTabs = computed(() => ((this.isOrg() ? ['score', 'lineup', 'ratings', 'manage'] : ['lineup', 'score', 'ratings']) as ('lineup' | 'score' | 'ratings' | 'manage')[])
    // With ratings off there's no such tab: what's left of it (kudos) sits right under the score.
    .filter(t => t !== 'ratings' || this.auth.ratingsOn()));
  viewTab = signal<'lineup' | 'score' | 'ratings' | 'manage'>('score');
  tabbed = computed(() => this.match()?.status === 'completed');
  /** The tab showing; ratings may be switched off while its tab is open. */
  shownView = computed(() => (this.viewTabs().includes(this.viewTab()) ? this.viewTab() : 'score'));
  show = (view: 'lineup' | 'score' | 'ratings' | 'manage') => !this.tabbed() || this.shownView() === view;
  /** Player of the Match, ratings and kudos: their own tab, or under the score when ratings are off. */
  showAfterMatch = () => this.show(this.auth.ratingsOn() ? 'ratings' : 'score');
  /** How many are checked in as here (on time or late). */
  arrivedCount = computed(() => (this.match()?.attendance || []).filter(a => a.state !== 'no_show').length);
  /** The net behind the score ripples, once per match. */
  fullTime = signal(false);
  /** The cards are being dealt onto the pitch (new teams made). */
  dealing = signal(false);
  private dealCards() {
    this.dealing.set(false);
    requestAnimationFrame(() => this.dealing.set(true));
    setTimeout(() => this.dealing.set(false), 2000);
  }
  ratingRows = computed(() => [...(this.match()?.playerRatings || [])].sort((a, b) => b.score - a.score));
  notifyNote = '';
  notifyOpen = signal<NotifyKind | null>(null);

  // Teams editor
  options = signal<TeamOption[]>([]);
  optionIndex = signal<number | null>(null);
  draftA = signal<string[]>([]);
  draftB = signal<string[]>([]);
  extraPlayers = signal<Record<string, PublicPlayer>>({});
  dirty = signal(false);

  // Result editor
  scoreA = signal(0);
  scoreB = signal(0);
  scoreTouched = signal(false);
  goals = signal<Record<string, number>>({});

  // Organizer: everyone in the squad, for "add a player"
  squad = signal<PublicPlayer[]>([]);
  addPick = '';
  /** Organizer's starred players: listed first and addable with one tap. */
  favorites = signal<Set<string>>(new Set());

  isOrg = computed(() => this.auth.isOrganizer());
  players = computed(() => ({ ...(this.match()?.players ?? {}), ...this.extraPlayers() }));
  me = computed(() => this.auth.player()?._id ?? '');
  bench = computed(() => {
    const m = this.match();
    if (!m) return [];
    const inTeams = new Set([...this.draftA(), ...this.draftB()]);
    return m.rsvp.confirmed.filter(id => !inTeams.has(id));
  });
  played = computed(() => {
    const m = this.match();
    return m ? [...m.teamA, ...m.teamB] : [];
  });
  checkinList = computed(() => {
    const m = this.match();
    if (!m) return [];
    return [...new Set([...m.teamA, ...m.teamB, ...m.rsvp.confirmed])];
  });
  attendanceOf = (id: string): Attendance | undefined => this.match()?.attendance?.find(a => a.player === id);
  seenOf = (id: string) => !!this.match()?.seen?.includes(id);
  goalSum = computed(() => {
    const g = this.goals();
    const m = this.match();
    if (!m) return { a: 0, b: 0 };
    const sum = (ids: string[]) => ids.reduce((s, id) => s + (g[id] || 0), 0);
    return { a: sum(m.teamA), b: sum(m.teamB) };
  });
  unanswered = computed(() => {
    const m = this.match();
    if (!m) return [];
    const answered = new Set([...m.rsvp.confirmed, ...m.rsvp.waitlist, ...m.rsvp.out]);
    const fav = this.favorites();
    return this.squad().filter(p => !answered.has(p._id)).sort((a, b) => Number(fav.has(b._id)) - Number(fav.has(a._id)));
  });
  unansweredPages = new Paged(() => this.unanswered());
  /** Everyone who hasn't answered, regulars first marked with a star. */
  addOptions = computed(() => this.unanswered().map(p => ({ value: p._id, label: (this.favorites().has(p._id) ? '★ ' : '') + p.name, avatar: p.avatarUrl, person: true })));
  statusOptions = computed(() => [
    { value: 'in', label: this.i18n.t('home.in') },
    { value: 'out', label: this.i18n.t('home.out') },
    { value: 'remove', label: this.i18n.t('match.remove') }
  ]);
  favoriteUnanswered = computed(() => this.unanswered().filter(p => this.favorites().has(p._id)));
  /** How many a reminder would reach (not yourself). */
  remindable = computed(() => this.unanswered().filter(p => p._id !== this.me()).length);
  tabs = computed<Tab[]>(() => {
    const m = this.match();
    if (!m) return [];
    if (m.status === 'completed') return ['result', 'checkin'];
    // Played but no result yet: open on Result.
    if (m.kickedOff) return ['result', 'teams', 'checkin', 'players'];
    return ['players', 'teams', 'checkin', 'result'];
  });

  constructor() {
    // Someone replied, the organizer sent a message…: refresh, keeping half-typed results and teams.
    inject(LiveService).on(['matches'], e => {
      if (e.id && e.id !== this.id()) return;
      this.api.match(this.id()).then(m => this.setMatch(m, true)).catch(() => {});
    });
  }

  /** Back to where you came from (the same tab and page of Matches); opened from a link, to Matches. */
  back() {
    goBack(this.router, '/matches');
  }

  async ngOnInit() {
    this.links.load();
    this.api.settings().then(s => this.groupName.set(s.groupName)).catch(() => {});
    await this.load();
  }

  /** More than 3 hours after kick-off, "Arrived" would count the hours since: ask on time / minutes late instead. */
  afterMatch = computed(() => {
    const m = this.match();
    return !!m && (m.status === 'completed' || Date.now() - new Date(m.kickoff).getTime() > 3 * 3600 * 1000);
  });

  async checkInLate(playerId: string) {
    const typed = await this.ui.confirm({
      title: this.i18n.t('match.lateTitle', { name: this.name(playerId) }),
      confirm: this.i18n.t('app.save'),
      input: { label: this.i18n.t('match.lateLabel'), type: 'text' }
    });
    if (typeof typed !== 'string' || !typed.trim()) return;
    const minutes = Number(typed.trim());
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      this.ui.toast(this.i18n.t('match.lateInvalid'), 'error');
      return;
    }
    this.run(() => this.api.checkIn(this.id(), playerId, 'arrived', minutes));
  }

  async load() {
    this.loading.set(true);
    this.failed.set(false);
    const saved = this.api.cached.match(this.id());
    if (this.api.showNow(saved)) this.setMatch(saved.data);
    try {
      const m = await this.api.match(this.id());
      this.setMatch(m);
      this.welcome(m);
      const wanted = this.tabParam();
      this.tab.set(wanted && this.tabs().includes(wanted) ? wanted : this.tabs()[0]);
      if (this.isOrg()) {
        this.api.players().then(list => this.squad.set(list)).catch(() => {});
        this.api.favorites().then(ids => this.favorites.set(new Set(ids))).catch(() => {});
      }
    } catch (err) {
      if (saved) { if (!this.match()) this.setMatch(saved.data); } else { this.ui.error(err); this.failed.set(true); }
    } finally {
      this.loading.set(false);
    }
  }

  /** live: a background refresh, which must not overwrite a result you're entering. */
  private setMatch(m: MatchWithPlayers, live = false) {
    this.match.set(m);
    this.api.remember.match(m);
    if (!this.dirty()) {
      this.draftA.set(m.teamA);
      this.draftB.set(m.teamB);
    }
    if (live) return;
    const g: Record<string, number> = {};
    for (const s of m.stats) g[s.player] = s.goals;
    this.goals.set(g);
    this.scoreA.set(m.score?.a ?? 0);
    this.scoreB.set(m.score?.b ?? 0);
    this.scoreTouched.set(!!m.score);
  }

  private async run(fn: () => Promise<MatchWithPlayers | void>, okText?: string) {
    this.busy.set(true);
    try {
      const res = await fn();
      if (res) this.setMatch(res);
      if (okText) this.ui.toast(okText);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  // ── Players tab ──────────────────────────────────────
  onRsvp(m: MatchWithPlayers) {
    this.match.set(m);
    this.api.remember.match(m);
  }
  setStatus(playerId: string, status: RsvpStatus | 'remove') {
    this.run(() => this.api.setRoster(this.id(), playerId, status));
  }
  addPlayer(status: RsvpStatus, id = this.addPick) {
    if (!id) return;
    if (id === this.addPick) this.addPick = '';
    const p = this.squad().find(x => x._id === id);
    if (p) this.extraPlayers.update(x => ({ ...x, [id]: p }));
    this.setStatus(id, status);
  }
  shareInvite() {
    const m = this.match()!;
    const when = this.i18n.date(m.kickoff, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const left = m.capacity - m.rsvp.confirmed.length;
    this.ui.share(`⚽ ${m.place} · ${when}\n${this.i18n.t('home.spots', { n: m.rsvp.confirmed.length, cap: m.capacity })}${left > 0 ? ` · ${this.i18n.t('home.spotsLeft', { n: left })}` : ''}\n\n${this.i18n.t('match.replyText')}\n${this.links.url(`/matches/${m._id}`)}`);
  }
  shareRating() {
    const m = this.match()!;
    this.ui.share(`⭐ ${m.place}\n${this.i18n.t('match.rateText')}\n${this.links.url(`/matches/${m._id}/rate`)}`);
  }

  // ── Teams tab ────────────────────────────────────────
  async suggest() {
    this.busy.set(true);
    try {
      const res = await this.api.suggestTeams(this.id());
      this.extraPlayers.update(x => ({ ...x, ...res.players }));
      this.options.set(res.options);
      this.pickOption(0);
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }
  pickOption(i: number) {
    const o = this.options()[i];
    if (!o) return;
    this.optionIndex.set(i);
    this.draftA.set(o.teamA);
    this.draftB.set(o.teamB);
    this.dirty.set(true);
    this.dealCards();
    this.ui.haptic();
  }
  onPitchChange(e: { teamA: string[]; teamB: string[] }) {
    this.draftA.set(e.teamA);
    this.draftB.set(e.teamB);
    this.optionIndex.set(null);
    this.dirty.set(true);
  }
  async saveTeams(publish: boolean) {
    await this.run(async () => {
      const m = await this.api.saveTeams(this.id(), this.draftA(), this.draftB(), publish);
      this.dirty.set(false);
      return m;
    }, this.i18n.t(publish ? 'match.published' : 'app.saved'));
  }
  async shareTeams() {
    const m = this.match()!;
    const p = this.players();
    // No ratings in what goes to the group, and everyone under their own name.
    const names = (ids: string[]) => ids.map(id => (p[id] ? publicName(p[id]) : '?')).join(this.i18n.lang() === 'ar' ? '، ' : ', ');
    const when = this.i18n.date(m.kickoff, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const title = (w: 'a' | 'b') => this.i18n.t(w === 'a' ? 'match.teamA' : 'match.teamB');
    const text = `⚽ ${m.place} · ${when}\n\n🔴 ${title('a')}: ${names(this.draftA())}\n🔵 ${title('b')}: ${names(this.draftB())}`;

    let files: File[] | undefined;
    const pitch = this.pitch();
    if (pitch) {
      pitch.sharing.set(true);
      try {
        await new Promise(resolve => setTimeout(resolve, 80)); // let the pitch redraw
        const el = pitch.el.nativeElement.querySelector('.pitch') as HTMLElement | null;
        if (el) {
          const { toBlob } = await import('html-to-image');
          const blob = await toBlob(el, { pixelRatio: 2, cacheBust: true });
          if (blob) files = [new File([blob], 'teams.png', { type: 'image/png' })];
        }
      } catch { /* share text only */ } finally {
        pitch.sharing.set(false);
      }
    }
    await this.ui.share(text, files);
  }

  // ── Check-in tab ─────────────────────────────────────
  setPaid(playerId: string, paid: boolean) {
    this.run(() => this.api.setPaid(this.id(), playerId, paid));
  }

  checkIn(playerId: string, state: 'arrived' | 'no_show' | 'clear', minutesLate?: number) {
    this.ui.haptic();
    this.run(() => this.api.checkIn(this.id(), playerId, state, minutesLate));
  }

  // ── Result tab ───────────────────────────────────────
  bumpGoals(id: string, delta: number) {
    this.goals.update(v => ({ ...v, [id]: Math.max(0, (v[id] || 0) + delta) }));
    if (!this.scoreTouched()) {
      this.scoreA.set(this.goalSum().a);
      this.scoreB.set(this.goalSum().b);
    }
    this.ui.haptic(6);
  }
  setScore(side: 'a' | 'b', delta: number) {
    this.scoreTouched.set(true);
    const sig = side === 'a' ? this.scoreA : this.scoreB;
    sig.set(Math.max(0, sig() + delta));
  }
  readonly incA = () => this.setScore('a', 1);
  readonly decA = () => this.setScore('a', -1);
  readonly incB = () => this.setScore('b', 1);
  readonly decB = () => this.setScore('b', -1);

  saveResult() {
    const stats = this.played().map(id => ({ player: id, goals: this.goals()[id] || 0 }))
      .filter(s => s.goals);
    this.run(() => this.api.saveResult(this.id(), { a: this.scoreA(), b: this.scoreB() }, stats), this.i18n.t('match.resultSaved'));
  }
  closeRatings() {
    this.run(() => this.api.closeRatings(this.id()), this.i18n.t('match.ratingsClosed'));
  }

  // ── Notify the group ─────────────────────────────────
  readonly notifyKinds: { kind: NotifyKind; icon: string; label: string; hint: string }[] = [
    { kind: 'ask', icon: '🙋', label: 'match.notifyAsk', hint: 'match.notifyAskHint' },
    { kind: 'soon', icon: '⏱', label: 'match.notifySoon', hint: 'match.notifySoonHint' },
    { kind: 'message', icon: '📣', label: 'match.notifyMessage', hint: 'match.notifyMessageHint' },
    { kind: 'details', icon: '✉️', label: 'match.notifyDetails', hint: 'match.notifyDetailsHint' }
  ];

  lastSent(kind: NotifyKind) {
    const n = [...(this.match()?.notifications ?? [])].reverse().find(x => x.kind === kind);
    if (!n) return '';
    const ago = Date.now() - new Date(n.at).getTime();
    return ago < 60_000 ? this.i18n.t('match.notifyJustSent') : this.i18n.t('match.notifyLast', { t: this.i18n.duration(ago) });
  }

  async sendNotify(kind: NotifyKind) {
    this.busy.set(true);
    try {
      const res = await this.api.notify(this.id(), kind, this.notifyNote.trim() || undefined);
      this.setMatch(res.match);
      this.notifyOpen.set(null);
      this.notifyNote = '';
      this.ui.toast(this.i18n.t('match.notifySent', { n: res.recipients }));
    } catch (err) {
      this.ui.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  // ── Match actions ────────────────────────────────────
  setRepeat(repeatWeekly: boolean) {
    this.run(() => this.api.updateMatch(this.id(), { repeatWeekly }), this.i18n.t('app.saved'));
  }
  async cancelMatch() {
    const ok = await this.ui.confirm({ title: this.i18n.t('match.cancelMatch'), body: this.i18n.t('match.cancelConfirm'), confirm: this.i18n.t('match.cancelMatch'), danger: true });
    if (ok) this.run(() => this.api.updateMatch(this.id(), { cancelled: true }));
  }
  async deleteMatch() {
    const ok = await this.ui.confirm({ title: this.i18n.t('match.deleteMatch'), body: this.i18n.t('match.deleteConfirm'), confirm: this.i18n.t('app.delete'), danger: true });
    if (!ok) return;
    await this.run(() => this.api.deleteMatch(this.id()).then(() => undefined));
    this.router.navigate(['/matches']);
  }

  name = (id: string) => this.players()[id]?.name ?? this.i18n.t('card.formerPlayer');
  teamName = (which: 'a' | 'b') => this.i18n.t(which === 'a' ? 'match.teamA' : 'match.teamB');
  time = (iso: string | null) => (iso ? this.i18n.date(iso, { hour: '2-digit', minute: '2-digit' }) : '');
  side = (id: string) => (this.match()?.teamA.includes(id) ? 'A' : this.match()?.teamB.includes(id) ? 'B' : '');
}
