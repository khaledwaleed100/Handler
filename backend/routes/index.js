import { Router } from 'express';
import { sameSiteOnly } from '../middlewares/sameSiteOnly.js';
import { protect, organizerOnly } from '../middlewares/authMiddleware.js';
import { authLimiter, strictLimiter, passwordLimiter } from '../middlewares/rateLimiter.js';
import * as auth from '../controllers/authController.js';
import * as me from '../controllers/meController.js';
import * as extras from '../controllers/extrasController.js';
import * as matches from '../controllers/matchController.js';
import * as org from '../controllers/organizerController.js';
import * as news from '../controllers/announcementController.js';
import * as benchmarks from '../controllers/benchmarkController.js';
import * as team from '../controllers/teamController.js';
import { applyAliases } from '../middlewares/aliases.js';
import { broadcast, subscribe, topicFor } from '../services/eventsService.js';

/**
 * Every API route in one place, so access rules are easy to review:
 *   public       → no login
 *   protect      → any signed-in member
 *   organizerOnly → the organizer
 * Express 5 forwards errors from async handlers automatically.
 */
const router = Router();

// After every successful change, tell the open apps which screens to reload.
router.use((req, res, next) => {
    const change = topicFor(req.method, req.path);
    if (change) {
        res.on('finish', () => {
            if (res.statusCode < 400) broadcast(change.topic, change.id ? { id: change.id } : {});
        });
    }
    next();
});

// ── Public ──────────────────────────────────────────────
router.get('/auth/invite/:code', strictLimiter, auth.checkInvite);
router.post('/auth/register', authLimiter, auth.register);
router.post('/auth/login', authLimiter, auth.login);
router.post('/auth/google', authLimiter, auth.googleSignIn);
router.post('/auth/google/complete', authLimiter, auth.googleComplete);
router.get('/config', auth.publicConfig);
// The only two calls that run on the sign-in cookie (read with utils/readCookie.js, no cookie middleware).
// Each is checked to come from our own site (see middlewares/sameSiteOnly.js).
router.post('/auth/refresh', sameSiteOnly, auth.refresh);
router.post('/auth/logout', sameSiteOnly, auth.logout);
router.post('/auth/forgot', strictLimiter, auth.forgotPassword);
router.post('/auth/reset', strictLimiter, auth.resetPassword);

// ── Members ─────────────────────────────────────────────
router.use(protect);
router.use(applyAliases);

router.get('/events', subscribe);

router.get('/home', org.home);
router.get('/leaders', org.getLeaders);
router.get('/team-of-week', team.getTeamOfWeek);
router.get('/settings', org.publicSettings);

router.get('/me', me.getMe);
router.put('/me', me.updateMe);
router.put('/matches/:id/kudos', extras.giveKudos);
router.get('/me/notifications', me.getInbox);
router.post('/me/notifications/read', me.markInboxRead);
router.delete('/me', passwordLimiter, me.deleteMe);
router.put('/me/ratings-visibility', me.setRatingVisibility);
router.put('/me/password', passwordLimiter, me.changePassword);
router.put('/me/aliases/:playerId', me.setAlias);
router.post('/me/avatar', me.avatarUpload.single('avatar'), me.uploadAvatar);
router.put('/me/figure', me.setFigure);
router.get('/me/preferences', me.getPreferences);
router.put('/me/preferences', me.setPreferences);
router.get('/me/attendance', me.getMyAttendance);
router.get('/me/progress', me.getProgress);
router.post('/me/attendance/:matchId/dispute', me.disputeAttendance);
router.post('/me/push', me.addPushSubscription);
router.delete('/me/push', me.removePushSubscription);
router.post('/me/feedback', me.sendFeedback);

// What's new: announcements from the organizer
router.get('/announcements', news.list);
router.post('/announcements/:id/seen', news.markSeen);

router.get('/players', me.listPlayers);
router.get('/players/:id', me.getPlayer);

router.get('/matches', matches.listMatches);
router.get('/matches/calendar', matches.calendar);
router.get('/matches/:id', matches.getMatch);
router.post('/matches/:id/rsvp', matches.rsvp);
router.get('/matches/:id/rating-task', matches.getRatingTask);
router.post('/matches/:id/ratings', matches.submitRatings);


// ── Organizer ───────────────────────────────────────────
router.post('/matches', organizerOnly, matches.createMatch);
router.put('/matches/:id', organizerOnly, matches.updateMatch);
router.put('/matches/:id/paid', organizerOnly, extras.setPaid);
router.get('/organizer/venues', organizerOnly, extras.listVenues);
router.delete('/organizer/venues/:id', organizerOnly, extras.removeVenue);
router.delete('/matches/:id', organizerOnly, matches.deleteMatch);
router.get('/organizer/trash', organizerOnly, matches.getTrash);
router.post('/organizer/trash/:id/restore', organizerOnly, matches.restoreFromTrash);
router.post('/matches/:id/roster', organizerOnly, matches.setRosterStatus);
router.post('/matches/:id/teams/suggest', organizerOnly, matches.suggestTeams);
router.put('/matches/:id/teams', organizerOnly, matches.saveTeams);
router.post('/matches/:id/checkin', organizerOnly, matches.checkInPlayer);
router.post('/matches/:id/result', organizerOnly, matches.saveResult);
router.post('/matches/:id/notify', organizerOnly, matches.notifyGroup);
router.post('/matches/:id/finalize-ratings', organizerOnly, matches.closeRatings);


router.get('/organizer/overview', organizerOnly, org.overview);
router.get('/organizer/summary', organizerOnly, org.getSummary);
router.get('/organizer/benchmarks', organizerOnly, benchmarks.getBenchmarks);
router.put('/organizer/benchmarks', organizerOnly, benchmarks.setBenchmarks);
router.get('/organizer/announcements', organizerOnly, news.organizerList);
router.post('/organizer/announcements', organizerOnly, news.create);
router.delete('/organizer/announcements/:id', organizerOnly, news.remove);
router.get('/organizer/announcements/:id/seen', organizerOnly, news.seenBy);
router.post('/organizer/announcements/:id/remind', organizerOnly, news.remind);
router.put('/organizer/settings', organizerOnly, org.updateSettings);
router.post('/organizer/test-email', organizerOnly, strictLimiter, org.testEmail);
router.post('/organizer/invite/reset', organizerOnly, org.resetInvite);
router.get('/organizer/invite', organizerOnly, org.getInvite);
router.post('/organizer/test-push', organizerOnly, org.testPush);
router.get('/organizer/players/:id/report', organizerOnly, org.getReport);
router.get('/organizer/favorites', organizerOnly, org.getFavorites);
router.put('/organizer/players/:id/favorite', organizerOnly, org.setFavorite);
router.delete('/organizer/players/:id', organizerOnly, org.removeMember);
router.post('/organizer/disputes', organizerOnly, org.resolveDispute);

export default router;
