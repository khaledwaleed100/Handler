# ⚽ The Handler

A phone-first app for one friends' football group. Players join with an invite link and look after their own profile. The app collects replies, makes fair teams and keeps everyone's rating honest, so the organizer doesn't have to.

## How it works

**Joining.** The organizer shares an invite link (Organizer → Invite link). Players sign up (with Google or a password), pick a position, rate themselves honestly and agree to share their phone number with the organizer only.

**Crests, not numbers.** Players never see ratings. Everyone gets a crest from their strongest skill (The Rocket, The Finisher, The Playmaker, The Wall, The Powerhouse, The Keeper). Two skills that stand out together give a blended crest (The Sniper, The Hunter, The Reader and so on, one for each of the ten pairs), and someone strong at everything is The Captain. Blended crests and The Captain need ratings from 4+ teammates. Each side's team name comes from its players' crests.

**Private levels.** Behind the crest sits a level: Prospect, Regular, Core, Elite or Legend, each with three steps (I, II, III). A player sees only their own level, shown as a shield, and it shows their best this year so it never drops. The organizer sees everyone's level and can lock a player to one.

**Ratings nobody can game.** Each player's rating comes from three sources:

| Source | How it's used |
|---|---|
| Self-rating | Starting point only. Pulled halfway to average; goalkeeping starts at 50 for everyone. |
| Teammates (bar votes) | After each match, everyone rates 4 teammates. For each of six skills they slide a bar (25 to 95) up or down from where the player stands, with the best player of that skill shown as a marker. A bar left alone means "no different". Trimmed, rater-weighted averages ignore revenge ratings and friends inflating friends, and a voter's habit of pushing everyone up is taken off their votes. |
| Results (Elo) | Wins, losses and goal difference. Can't be faked, but shared by the whole team, so it counts for 20% once a player has 5 matches. |

Playing the group's recent matches adds a small attendance bonus. The rating moves at most 3 points per match. The organizer can add a small, recorded correction (−5 to +5, with a reason) that fades over 5 matches.

**The organizer checks the votes.** On the Ratings screen the organizer sees every bar vote by name, can ignore a single vote or everything one voter said about one player, sees who would change before recalculating, and gets a flag for a voter who keeps rating someone far from everyone else. Each player has a rating report that explains every change, match by match.

**Punctuality.** The organizer taps "Arrived" at the pitch, and the time is saved. Players see their own record and can tap "This is wrong" within 48 hours; the organizer accepts or rejects it. Other players never see anyone's punctuality.

**Behaviour, privately.** After each match: "Happy to play with them again? 👍/👎". Only a pattern from 3+ different people raises a quiet flag for the organizer. Nobody sees individual answers.

**Who plays with whom.** Each player privately picks up to 3 people they enjoy playing with and up to 2 they'd rather not be teamed with. Only the team-maker reads these. The organizer sees only "8/10 wishes met".

**Fair teams.** The team-maker tries every possible split (126 for 10 players) and weighs: equal strength, keepers on different sides, defenders and forwards spread out, wishes, and not the same teammates every week. It offers 3 options. The organizer can swap players on the pitch, then publish and share to WhatsApp as an image.

**Polls and awards.** Player of the Match is voted after each game. Every Friday the app picks the Team of the Week and opens a 24-hour Player of the Week vote; Player of the Month follows on the 1st once the month has 6+ matches. Only players of that week or month can vote, and each vote counts by matches played. Results show for 24 hours on the Polls screen, then stay in its history. Badges (bronze, silver, gold) and an awards table cover goals, awards, attendance, streaks and the best duo.

**Announcements and news.** The organizer can post an update to the whole group. It arrives by phone notification and email, sits on the News screen (newest first), and the organizer sees who has seen it and can remind only those who haven't.

**Reaching people.** The organizer can notify the group from any match ("Are you in?", "Kick-off soon", or a short message), by phone notification and email, and sees who has answered, who opened the match without answering, and who hasn't opened it at all. Reminders go out automatically the day before and about 2 hours before kick-off. The Organizer screen also shows app usage (active members, reply rate, rating completion) and a weekly summary, counts only.

**Everything else.** In / Out replies with an automatic waitlist, a calendar, "Add to calendar", weather at kick-off, a personal progress page with streaks, English and Arabic (right-to-left), dark and light themes, and installation as a phone app.

## Privacy rules (enforced on the server, in `backend/services/views.js`)

- **Everyone sees:** name, photo, position, crest, stats, form, positive badges. No ratings or levels.
- **A player also sees:** their own level (best this year), punctuality and a private "on the up" cheer. No numbers.
- **The organizer also sees:** every rating and level, bar votes by name, contact details (phone only if the player agreed), punctuality, the concern flag, the adjustment reason and history.
- **Nobody ever sees:** Player of the Match votes, "play again" answers, play-with / prefer-not picks. Players never see who rated whom.

## Running it locally

```bash
cd backend && npm install
cd ../frontend && npm install && npm run build
cd ../backend && npm run demo
```

`npm run demo` starts the app at http://localhost:3000 on a **temporary in-memory database** with a sample group, so it never touches your real data. Logins: `organizer@demo.test` / `demo1234`, or a player such as `omar@demo.test` / `demo1234`.

Tests (181, including a full match-week run through the API):

```bash
cd backend && npm test
```

## Deploying

Step by step, including Google sign-in, Cloudinary, Gmail and the environment variables: see [DEPLOY.md](DEPLOY.md).

## Structure

```
backend/
  models/        User, Player, Match, PeerRating, RatingHistory, Preference, Settings, Poll,
                 Announcement, Feedback
  services/      ratingService (rating maths, levels, crests), balancingService (team-maker),
                 standingsService (recomputes everyone from match history),
                 matchService (replies, waitlist, results, rating rounds), pollService, awardsService,
                 badgeService, schedulerService (reminders, weekly/monthly awards), reportService,
                 summaryService, teamNames, views (privacy), push, email
  controllers/   auth (incl. Google), me, matches, organizer, polls, announcements, ratingsAdmin
  routes/index.js   every route and who may call it, in one file
  tests/         unit tests + end-to-end API tests (bar ratings, crests, announcements, awards, ...)
frontend/src/app/
  core/          API client, login session, translations (en/ar), theme, models
  shared/ui/     pitch, player card, reply card, announcement card, icons, pop-ups
  features/      home, news, matches, match, rate, squad, polls, me, organizer, auth
```
