# ⚽ The Handler

A phone-first app for one friends' football group. Players join with an invite link and look after their own profile. The app collects replies, makes fair teams and keeps everyone's rating honest, so the organizer doesn't have to.

## How it works

**Joining.** The organizer shares an invite link (Organizer → Invite link). Players sign up (with Google or a password), pick a position, rate themselves honestly and agree to share their phone number with the organizer only.

**Ratings out of 10.** Everyone has a rating from 0 to 10 with one decimal, as football apps show it. Each player can turn **Ratings and voting** off (Me → Settings): they then see no ratings anywhere, not even their own, get no votes to give, and other players don't see their rating. Teammates still rate them, because the team-maker needs their level. The setting can be changed three times a month. (Inside, ratings are stored on a 1-99 scale.)

**Ratings one vote can't wreck.** Each player's rating comes from three sources:

| Source | How it's used |
|---|---|
| Self-rating | Starting point only. Pulled halfway to average, never more than 1.0 away from it; goalkeeping starts at 50 for everyone. Until a player has been rated, the team-maker counts them as average. |
| Teammates (bar votes) | After each match, everyone rates 5 other players, from either team (so most players still get 3 votes when a few people don't vote; anyone who hasn't voted gets one reminder 12 hours before voting closes). For each of six skills they slide a bar up or down from where the player stands, with the best player of that skill shown as a marker. A bar left alone means "no different". |
| Results (Elo) | Wins, losses and goal difference. Shared by the whole team, so it counts for 20% once a player has 5 matches. |

**Each match counts only for itself.** A match moves the overall by its own effect (the result, that match's votes, attendance), and the rating report lists every part. If the limit holds part of it back, that part is dropped, not carried into the next match. One exception: a rating more than 0.3 away from what the skills say moves 0.1 closer each match, so it can't stay stuck far from its skills.

With 4 or more votes, the middle vote decides, so one harsh or one friendly voter can't drag a rating; a vote far from the others is softened, never thrown away. A match with fewer than 3 votes about a player moves nothing, so a single vote can't be read off a rating. Fewer voters move a rating less, no skill moves more than 0.5 in a match, and the overall moves at most 0.3 in a match and at most 0.3 up or down in a week. Playing the group's recent matches adds a small attendance bonus. Someone marked as a no-show gets nothing from that match (no result, goals, Elo or attendance).

**Votes are erased.** Once a match's rating round closes, the votes are turned into a summary that names nobody, and the votes themselves are deleted. The organizer doesn't see them: a rating report explains every change, match by match, including how many votes were softened.

**Player of the Match** goes to the player the voters moved up the most in that match (a bar left alone means "no different", so being rated highly overall isn't enough), from at least 3 voters, with goals breaking ties. A move counts as a share of the room the player had, so a strong player pushed to the top scores the same as anyone else pushed to the top. Match ratings run from 4.5 to 9.5 (an unchanged night is 6.5), and if nobody stood out there is no award that match.

**Kind by design.** A rise is put in the player's inbox; a drop isn't announced (it's still on their own page). Anyone can hide their numbers from other players.

**Kudos and badges.** After a match each player can give four positive stickers, one of each (Great spirit, Best pass, Hardest worker, Made us laugh) and each to a different player, whether they have ratings on or off; nobody sees who gave them. Badges are football crests earned by doing things (goals, wins, clean sheets, turning up, paying, each sticker and more), in six tiers from bronze to legend.

**Match day.** A line-up walk-out introduces both sides the first time a match with teams is opened. The organizer checks players in as on time or late and ticks who has paid. Players see their own punctuality and can tap "This is wrong" within 48 hours.

**Behaviour, privately.** After each match: "Happy to play with them again? 👍/👎". Only a pattern raises a quiet flag for the organizer.

**Who plays with whom.** Each player privately picks up to 3 people they enjoy playing with and up to 2 they'd rather not be teamed with. Only the team-maker reads these.

**Fair teams.** The team-maker tries every possible split and weighs: equal strength, keepers on different sides, defenders and forwards spread out, wishes, and not the same teammates every week. It offers 3 options. The organizer can tap a player to swap or move them, then publish and share to WhatsApp as an image.

**Saved pitches.** Places are remembered with their map link, and a new one can be chosen by dropping a pin on an OpenStreetMap map.

**News and reaching people.** The organizer can post announcements and notify the group from any match, by phone notification and email. Everything the app tells a person is kept in their updates inbox (the bell) for six months. Notifications, inbox messages and emails arrive in each person's chosen language (English or Arabic); what the organizer types is sent as written. Reminders go out automatically the day before and about 2 hours before kick-off.

**Everything else.** In / Out replies with an automatic waitlist, a calendar, "Add to calendar", weather at kick-off, a progress page with a match-rating chart, an awards table, English and Arabic (right-to-left), dark and light themes, small animations (which stop for "reduce motion"), and installation as a phone app.

## Privacy rules (enforced on the server, in `backend/services/views.js`)

- **Everyone sees:** name, photo, position, stats, form, badges, and ratings unless either side has turned them off.
- **A player also sees:** their own punctuality, payment ticks, badge progress and a private "on the up" cheer.
- **The organizer also sees:** (on the Organizer pages, even with their own ratings switched off) every rating and level, rating reports, contact details (phone only if the player agreed), punctuality, payments and the concern flag.
- **Nobody ever sees:** who rated whom, who sent a sticker, or play-with / prefer-not picks.

## Running it locally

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

The backend tests include a full match-week run through the API. The app tests need Chrome. GitHub runs both on pull requests.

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
                 Announcement, Notification, Venue, Feedback
  services/      ratingService (rating maths), standingsService (recomputes everyone from match
                 history, erases counted votes), matchRatings (Player of the Match), badgeService,
                 balancingService (team-maker), matchService, schedulerService (reminders),
                 reportService, summaryService, views (privacy), push, email
  controllers/   auth (incl. Google), me, matches, extras (kudos, payments, pitches), organizer,
                 announcements, benchmark
  routes/index.js   every route and who may call it, in one file
  scripts/       demo, eraseVotes, resetData
  tests/         unit tests + end-to-end API tests
frontend/src/app/
  core/          API client, login session, translations (en/ar), theme, models
  shared/ui/     pitch, player card, reply card, badges, line-up walk-out, kudos, icons, pop-ups
  features/      home, news, matches, match, rate, squad, me, organizer, auth
```
