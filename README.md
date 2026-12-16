# ⚽ The Handler

A phone-first app for one friends' football group. Players join with an invite link and look after their own profile. The app collects replies, makes fair teams and keeps everyone's rating honest, so the organizer doesn't have to.

## How it works

**Joining.** The organizer shares an invite link (Organizer → Invite link). Players sign up (with Google or a password), pick a position, rate themselves honestly and agree to share their phone number with the organizer only.

**Ratings out of 10.** Everyone has a rating from 0 to 10 with one decimal, as football apps show it. Each player can turn ratings off, which works both ways: they see nobody's rating and nobody sees theirs. The setting can be changed three times a month. (Inside, ratings are stored on a 1-99 scale.)

**Ratings one vote can't wreck.** Each player's rating comes from three sources:

| Source | How it's used |
|---|---|
| Self-rating | Starting point only. Pulled halfway to average; goalkeeping starts at 50 for everyone. |
| Teammates (bar votes) | After each match, everyone rates 4 teammates. For each of six skills they slide a bar up or down from where the player stands, with the best player of that skill shown as a marker. A bar left alone means "no different". |
| Results (Elo) | Wins, losses and goal difference. Shared by the whole team, so it counts for 20% once a player has 5 matches. |

**Each match counts only for itself.** A match moves the overall by its own effect (the result, that match's votes, attendance), and the rating report lists every part. If the limit holds part of it back, that part is dropped, not carried into the next match.

A vote far from the others is softened, never thrown away. Fewer voters move a rating less, no skill moves more than 0.5 in a match, and the overall moves at most 0.3. Playing the group's recent matches adds a small attendance bonus. The organizer can lock a player to a level.

**Votes are erased.** Once a match's rating round closes, the votes are turned into a summary that names nobody, and the votes themselves are deleted. The organizer doesn't see them: a rating report explains every change, match by match, including how many votes were softened.

**Player of the Match** is the highest average rating of the match, from at least 3 voters, with goals breaking ties.

**Kudos and badges.** After a match each player can give up to two positive stickers (Great spirit, Best pass, Hardest worker, Made us laugh); nobody sees who gave them. Badges are football crests earned by doing things (goals, wins, clean sheets, turning up, paying, each sticker and more), in six tiers from bronze to legend.

**Match day.** A line-up walk-out introduces both sides, with each player's avatar in their team's colours, the first time a match with teams is opened. The organizer checks players in as on time or late and ticks who has paid. Players see their own punctuality and can tap "This is wrong" within 48 hours.

**3D avatars.** Each player can make a cartoon footballer (Me → My avatar): skin, hair and its colour, beard, eyebrows, boots, a shirt colour (10 to pick from) and a pose (standing, on the ball, celebrating, keeper, aeroplane, knee slide, siuuu, flex). The preview turns with a finger and moves into each new pose. "Show me as: Avatar / Photo" is a switch on the same screen. The avatar appears on the player's card and on the line-up walk-out; someone who hasn't made one gets a generated avatar on the line-ups, so every line-up looks complete. Avatars are built in code from a few stored choices (no model files), drawn once and kept on the phone; only the editor shows a live 3D view.

**Team of the Week.** A live accordion on the Me screen with the five players whose ratings are highest after their matches that week (goals break ties). Past weeks keep the team they had, and it can be shared as a picture.

**Safety nets.** A deleted match stays in Organizer → Group → Recently deleted for 2 days and can be restored with its teams and result. A nightly encrypted copy of the whole database is kept by GitHub for 2 days; setup and restore steps are in [DEPLOY.md](DEPLOY.md).

**Behaviour, privately.** After each match: "Happy to play with them again? 👍/👎". Only a pattern raises a quiet flag for the organizer.

**Who plays with whom.** Each player privately picks up to 3 people they enjoy playing with and up to 2 they'd rather not be teamed with. Only the team-maker reads these.

**Fair teams.** The team-maker tries every possible split and weighs: equal strength, keepers on different sides, defenders and forwards spread out, wishes, and not the same teammates every week. It offers 3 options. The organizer can tap a player to swap or move them, then publish and share to WhatsApp as an image.

**Saved pitches.** Places are remembered with their map link, and a new one can be chosen by dropping a pin on an OpenStreetMap map.

**News and reaching people.** The organizer can post announcements and notify the group from any match, by phone notification and email. Everything the app tells a person is kept in their updates inbox (the bell) for six months. Reminders go out automatically the day before and about 2 hours before kick-off.

**Everything else.** In / Out replies with an automatic waitlist, a calendar, "Add to calendar", weather at kick-off, a progress page with a match-rating chart, an awards table, English and Arabic (right-to-left), and installation as a phone app. It's built to feel smooth: dark (default) and light (warm ivory) themes that switch in one frame, a floating glass tab bar, soft emerald lights drifting behind the screens, fields that show what's wrong once you leave them, bottom sheets you can drag down to close, and a "Try again" card when a screen can't load. All motion stops for "reduce motion".

## Built with

- **App:** Angular 22 and TypeScript 6 (standalone components, signals), Tailwind CSS 3.
- **Avatars:** three.js, loaded only when an avatar is first needed, so the first download stays small.
- **Server:** Node 22, Express 5, MongoDB with Mongoose 9.
- **Hosting and services:** Render, MongoDB Atlas, Cloudinary (photos), Brevo (email), web-push (phone notifications), Google sign-in.

## Privacy rules (enforced on the server, in `backend/services/views.js`)

- **Everyone sees:** name, photo, position, stats, form, badges, and ratings unless either side has turned them off.
- **A player also sees:** their own punctuality, payment ticks, badge progress and a private "on the up" cheer.
- **The organizer also sees:** every rating and level, rating reports, contact details (phone only if the player agreed), punctuality, payments and the concern flag.
- **Nobody ever sees:** who rated whom, who sent a sticker, or play-with / prefer-not picks.

## Security

- **Sign-in:** a short-lived access token, plus a refresh cookie that is `httpOnly`, `secure`, `sameSite` and only sent to `/api/auth`. Those two cookie routes also check the request really comes from the app's own site (`backend/middlewares/sameSiteOnly.js`).
- **Abuse limits and clean input:** rate limits (`rateLimiter.js`) and input cleaning (`sanitize.js`). Every route's access rule is in `backend/routes/index.js`.
- **On GitHub:** CodeQL scans every pull request, and Dependabot proposes minor and patch updates each week (major versions are done by hand). The setup is in [DEPLOY.md](DEPLOY.md), "Security switches on GitHub".

## Running it locally

You need Node 22. Avatars need a browser with WebGL (every current phone and browser has it; without it the photo shows instead).

```bash
cd backend && npm install
cd ../frontend && npm install --legacy-peer-deps && npm run build
cd ../backend && npm run demo
```

`npm run demo` starts the app at http://localhost:3000 on a **temporary in-memory database** with a sample group, so it never touches your real data. Logins: `organizer@demo.test` / `demo1234`, or a player such as `omar@demo.test` / `demo1234`.

## Tests

```bash
cd backend && npm test
cd ../frontend && npm run test:ci
```

The backend tests include a full match-week run through the API. The app tests need Chrome. GitHub runs both, plus the CodeQL scan, on pull requests, and runs the encrypted database backup twice a day.

## Deploying

Step by step, including Google sign-in, Cloudinary, Gmail and the environment variables: see [DEPLOY.md](DEPLOY.md).

### Upgrading from the version with polls and crest animals

1. **Back up the database first.**
2. Deploy. Ratings stay as they are. Badges are counted again under the new thresholds on first start, so some earlier bronze ones go.
3. Votes from older matches stay until you erase them. From the `backend` folder, with `MONGO_URI` in `.env`:

   ```bash
   node scripts/eraseVotes.js         # shows what would happen, changes nothing
   node scripts/eraseVotes.js --yes   # erases the votes for good
   ```

Old poll records stay in the database, unused.

## Structure

```
backend/
  models/        User, Player, Match, PeerRating, RatingHistory, Preference, Settings, Poll,
                 Announcement, Notification, Venue, Feedback, Trash (recycle bin), figure (avatar choices)
  services/      ratingService (rating maths), standingsService (recomputes everyone from match
                 history, erases counted votes), matchRatings (Player of the Match), badgeService,
                 balancingService (team-maker), matchService, schedulerService (reminders),
                 reportService, summaryService, teamOfWeekService, trashService (recycle bin),
                 leadersService (awards table), activityService, photoService, eventsService
                 (live updates), views (privacy), push, email
  controllers/   auth (incl. Google), me, matches, extras (kudos, payments, pitches), organizer,
                 announcements, benchmark, team (Team of the Week)
  middlewares/   authMiddleware, sameSiteOnly, rateLimiter, sanitize
  routes/index.js   every route and who may call it, in one file
  scripts/       demo, eraseVotes, resetData, backup, restoreFromBackup
  tests/         unit tests + end-to-end API tests
frontend/src/app/
  core/          API client, login session, translations (en/ar), theme, models
  core/avatar/   the 3D figure (builder, choices, kits) and the picture cache
  shared/ui/     pitch, player card, reply card, badges, line-up walk-out, kudos, icons, pop-ups,
                 live avatar and picture, glass tab bar, team accordion, skeletons
  features/      home, news, matches, match, rate, squad, me, organizer, auth
.github/workflows/   backend tests, frontend tests, CodeQL, nightly backup
```
