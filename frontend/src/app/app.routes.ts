import { popupGuard } from './core/popup.service';
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AuthService } from './core/auth.service';
import { safeReturnUrl } from './core/util';

const signedIn: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  if (auth.isLoggedIn()) return true;
  const router = inject(Router);
  // Shared links carry the invite code, so someone new can sign up and come back here.
  const back = router.parseUrl(state.url);
  delete back.queryParams['invite'];
  const invite = route.queryParamMap.get('invite') ?? undefined;
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: router.serializeUrl(back), invite } });
};

const signedOut: CanActivateFn = route => (inject(AuthService).isLoggedIn()
  ? inject(Router).parseUrl(safeReturnUrl(route.queryParamMap.get('returnUrl')))
  : true);

/** Waits for the session check first, so a fresh start on an organizer link isn't sent to Home. */
const organizer: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isOrganizer()) await auth.pending();
  return auth.isOrganizer() ? true : router.createUrlTree(['/home']);
};

/** Screens load on demand, so the first load on a phone stays small. */
const screens: Routes = [
  { path: 'login', canActivate: [signedOut], loadComponent: () => import('./features/auth/login.page').then(m => m.LoginPage) },
  { path: 'join/:code', canActivate: [signedOut], loadComponent: () => import('./features/auth/join.page').then(m => m.JoinPage) },
  { path: 'forgot', canActivate: [signedOut], loadComponent: () => import('./features/auth/forgot.page').then(m => m.ForgotPage) },

  { path: 'home', canActivate: [signedIn], loadComponent: () => import('./features/home/home.page').then(m => m.HomePage) },
  { path: 'news', canActivate: [signedIn], loadComponent: () => import('./features/news/news.page').then(m => m.NewsPage) },
  { path: 'matches', canActivate: [signedIn], loadComponent: () => import('./features/matches/matches.page').then(m => m.MatchesPage) },
  { path: 'calendar', canActivate: [signedIn], loadComponent: () => import('./features/matches/calendar.page').then(m => m.CalendarPage) },
  { path: 'matches/:id', canActivate: [signedIn], loadComponent: () => import('./features/matches/match.page').then(m => m.MatchPage) },
  { path: 'matches/:id/rate', canActivate: [signedIn], loadComponent: () => import('./features/rate/rate.page').then(m => m.RatePage) },
  { path: 'squad', canActivate: [signedIn], loadComponent: () => import('./features/squad/squad.page').then(m => m.SquadPage) },
  { path: 'squad/awards', canActivate: [signedIn], loadComponent: () => import('./features/squad/awards.page').then(m => m.AwardsPage) },
  { path: 'squad/:id', canActivate: [signedIn], loadComponent: () => import('./features/squad/player.page').then(m => m.PlayerPage) },
  { path: 'vote', canActivate: [signedIn], loadComponent: () => import('./features/polls/polls.component').then(m => m.PollsComponent) },
  { path: 'me/progress', canActivate: [signedIn], loadComponent: () => import('./features/me/progress.page').then(m => m.ProgressPage) },
  { path: 'me', canActivate: [signedIn], loadComponent: () => import('./features/me/me.page').then(m => m.MePage) },
  { path: 'organizer/ratings', canActivate: [signedIn, organizer], loadComponent: () => import('./features/organizer/ratings.page').then(m => m.RatingsAdminPage) },
  { path: 'organizer/report/:id', canActivate: [signedIn, organizer], loadComponent: () => import('./features/organizer/report.page').then(m => m.ReportPage) },
  { path: 'organizer', canActivate: [signedIn, organizer], loadComponent: () => import('./features/organizer/organizer.page').then(m => m.OrganizerPage) },

  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: '**', redirectTo: 'home' }
];

/** On every screen, Back first closes an open pop-up. */
export const routes: Routes = screens.map(route => (route.redirectTo === undefined ? { ...route, canDeactivate: [popupGuard] } : route));
