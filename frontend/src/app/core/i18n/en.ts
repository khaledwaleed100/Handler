/** English strings. Keys are grouped by screen. `{name}` placeholders are filled by the t pipe. */
export const en = {
  app: { savedCopyServer: 'The server didn\'t answer · showing what you saw {t} ago', name: 'The Handler', waking: 'Waking the server up…', offline: 'You are offline', retry: 'Try again', loading: 'Loading…', save: 'Save', saved: 'Saved', cancel: 'Cancel', close: 'Close', back: 'Back', next: 'Next', done: 'Done', delete: 'Delete', edit: 'Edit', yes: 'Yes', no: 'No', or: 'or', optional: 'optional', copy: 'Copy', copied: 'Copied', share: 'Share', error: 'Something went wrong', confirm: 'Are you sure?', welcome: 'Welcome back, {name} 👋', minChars: 'At least {min} characters ({n}/{min})', savedCopy: 'Offline · showing what you saw {t} ago', savedCopyRecent: 'Offline · showing the last saved copy' },
  nav: { home: 'Home', matches: 'Matches', squad: 'Squad', vote: 'Vote', me: 'Me', organizer: 'Organizer' },
  pos: { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward', short_GK: 'GK', short_DEF: 'DEF', short_MID: 'MID', short_FWD: 'FWD' },
  attr: { pace: 'Pace', attack: 'Attack', passing: 'Passing', defence: 'Defence', physical: 'Physical', goalkeeping: 'Goalkeeping', short_pace: 'PAC', short_attack: 'ATT', short_passing: 'PAS', short_defence: 'DEF', short_physical: 'PHY', short_goalkeeping: 'GK' },
  badge: { reliable: 'Reliable', mvp: 'MVP ×{n}', scorer: 'Scorer', veteran: 'Veteran', streak: '{n} in a row', unbeaten: 'Unbeaten {n}' },
  badgeHint: { reliable: 'On time for at least 9 of every 10 matches (after 5 or more).', scorer: 'Scores at least a goal a match on average (after 5 matches).', streak: 'Matches in a row they turned up for. It ends with a missed match.', unbeaten: 'Matches in a row without a loss. It ends with a loss.', mvp: 'Player of the Match awards.', veteran: 'Matches played.' },
  live: 'Right now',
  tacc: { profile: 'Profile' },
  earned: {
    title: 'Badges', all: 'All badges', none: 'No badges yet. They come with goals, awards and turning up.', how: 'How to earn it', tier1: 'Bronze', tier2: 'Silver', tier3: 'Gold', notYet: 'Not yet',
    public: 'Everyone can see badges. Tap one to see how to earn it.',
    goals: 'Goals', goalsHint: '1, 10 and 50 goals',
    hatTrick: 'Hat-trick', hatTrickHint: '3 goals in one match: 1, 3 and 5 times',
    topScorer: 'Top scorer', topScorerHint: 'Most goals in a month: 1, 3 and 6 months',
    potm: 'Player of the Match', potmHint: '1, 5 and 10 times',
    totw: 'Team of the Week', totwHint: '1, 5 and 10 times',
    potw: 'Player of the Week', potwHint: '1, 3 and 5 times',
    potmo: 'Player of the Month', potmoHint: '1, 2 and 3 times',
    matches: 'Matches', matchesHint: '25, 50 and 100 matches',
    streak: 'Never misses', streakHint: '5, 10 and 20 matches in a row',
    unbeaten: 'Unbeaten', unbeatenHint: '5, 10 and 15 matches without a loss',
    fullMonth: 'Full month', fullMonthHint: 'Every match of a month: 1, 3 and 6 months',
    cleanSheet: 'Clean sheet', cleanSheetHint: 'In goal and nothing let in: 1, 5 and 10 times',
    duo: 'Dynamic duo', duoHint: '10, 25 and 50 matches with the same teammate',
    quick: 'First to say yes', quickHint: 'First "I\'m in" for a match: 5, 15 and 30 times'
  },
  tname: {
    format: '{trait} {animal}',
    rocket: 'Stallions', finisher: 'Cobras', playmaker: 'Stags', wall: 'Elephants', engine: 'Gorillas', keeper: 'Octopuses', falcon: 'Falcons', panther: 'Panthers', wolf: 'Wolves', tiger: 'Tigers', owl: 'Owls', bear: 'Bears', lion: 'Lions', greyhound: 'Greyhounds', buffalo: 'Buffalos', shark: 'Sharks', orca: 'Orcas',
    pace: 'Swift', attack: 'Deadly', passing: 'Clever', defence: 'Iron', physical: 'Mighty', goalkeeping: 'Safe'
  },
  matchDay: {
    title: 'Match day', kickoffIn: 'Kick-off in', playing: 'Playing now', since: 'Started {t} ago', result: 'Today\'s result', waitResult: 'Waiting for the result',
    directions: 'Directions', lineup: 'Who\'s in', waiting: 'Waiting list', teamsSoon: 'Teams come out before kick-off', rate: 'Rate your teammates',
    scorers: 'Goals', potm: 'Player of the Match', h: 'h', m: 'm', s: 's'
  },
  levelUp: { newLevel: 'New level!', newStep: 'Step up!', reached: 'You reached {name}', hint: 'Only you see this, and it stays with you all year.', ok: 'Nice' },
  top: {
    title: 'Top players', hint: 'The best player of each skill and where he stands. Voters see him as the marker on the rating bars; they never see a number. A skill you leave alone uses whoever is highest now.',
    auto: 'Automatic', saved: 'Saved', none: 'Pick a player', pick: 'Best at {skill}', needPlayer: 'Pick the player first'
  },
  votes: {
    title: 'Votes', tabMatches: 'Matches', tabFlags: 'Worth a look',
    visibleNote: 'Players are told you can see who gave which rating. They never see it themselves.',
    nVotes: '{n} votes', nIgnored: '{n} ignored', dirty: 'You changed which votes count. Recalculate to apply it.', recalc: 'Recalculate',
    ignore: 'Ignore', restore: 'Restore', ignoredTag: 'Ignored', aboutYou: 'About you',
    noMatches: 'No rated matches yet.', noVotes: 'No votes yet.', noFlags: 'Nothing stands out: nobody keeps rating someone far from everyone else.',
    below: 'Below', average: 'Avg', above: 'Above', again: 'Would play again', yes: 'Yes', no: 'No',
    flagHarsh: 'Keeps rating {name} far lower than everyone else', flagGenerous: 'Keeps rating {name} far higher than everyone else',
    flagMutual: 'These two keep rating each other far higher than everyone else',
    flagMeta: '{n} matches, about {d} points {dir}', lower: 'lower', higher: 'higher',
    ignoreAll: 'Ignore all their votes about {name}', restoreAll: 'Restore them', seeVotes: 'See the votes about {name}', playerTitle: 'Votes about {name}',
    previewTitle: 'Recalculate ratings', previewBody: 'This is who would change. Nothing is saved until you apply.', noChange: 'Nobody would change.',
    changeCount: '{n} would change', apply: 'Apply', applying: 'Applying…', applied: 'Recalculated: {n} changed', done: 'Done'
  },
  news: {
    title: 'What\'s new', all: 'All updates', gotIt: 'Got it', newChip: 'New', empty: 'No updates yet.',
    readNote: 'The organizer can see who has read this.',
    newUpdate: 'New update', composeTitle: 'Announce an update', titleLabel: 'Title', bodyLabel: 'What changed',
    titleHint: 'Short, like "Photos open bigger"', bodyHint: 'Say what you did and why it helps',
    arToggle: 'Add Arabic (optional)', titleArLabel: 'Arabic title', bodyArLabel: 'Arabic text',
    push: 'Send a phone notification', pushHint: 'Everyone gets it on their phone. Once every 10 minutes at most.',
    email: 'Also send an email', preview: 'How it looks on Home', send: 'Send', sending: 'Sending…', sent: 'Update sent', sentPush: 'Update sent and phones notified',
    deleteTitle: 'Delete this update?', deleteBody: 'It disappears for everyone.', delete: 'Delete', deleted: 'Update deleted',
    seenOf: '{a} of {b} seen', seenWho: 'Seen', notYet: 'Not yet', nobodyYet: 'Nobody yet', everyoneSeen: 'Everyone has seen it',
    remind: 'Remind those who haven\'t', reminded: 'Reminder sent to {n}', remindWait: 'Reminded recently',
    notified: 'Notified', emailed: 'Emailed', noneSent: 'No updates yet. Tell the group what you changed.', both: 'Write both Arabic fields, or neither.'
  },
  photo: { close: 'Close', profile: 'View profile' },
  card: { provisional: 'Provisional', provisionalHint: 'Not enough ratings yet', matches: 'Matches', goals: 'Goals', wins: 'Wins', mvps: 'MVPs', form: 'Form', formerPlayer: 'Former player', noShare: 'Your phone didn\'t share the picture, saving it instead', ready: 'Your card is ready', noPicture: 'Couldn\'t make the picture, sharing the text instead.' },

  auth: {
    googleAs: 'Signed in with Google as {email}', setupCode: 'Organizer setup code', setupCodeHint: 'The ORGANIZER_SETUP_CODE you set on the server. Not needed with Google.',
    welcome: 'Welcome back', signIn: 'Sign in', signingIn: 'Signing in…', email: 'Email', password: 'Password', forgot: 'Forgot password?',
    noAccount: 'No account? Ask the organizer for the invite link.', join: 'Join {group}', joinTitle: 'Create your player',
    invalidInvite: 'This invite link is not valid any more. Ask the organizer for a new one.', checkingInvite: 'Checking your invite…',
    name: 'Name', phone: 'Phone (WhatsApp)', position: 'Your position', newPassword: 'Password', passwordHint: 'At least 8 characters, with a letter and a number',
    selfTitle: 'Rate yourself honestly', selfHint: 'This is only a starting point. It fades out quickly once teammates rate you, so there is no point exaggerating.',
    consent: 'I agree to share my phone number and email with the organizer only. Other players never see them.',
    create: 'Create account', creating: 'Creating…', haveAccount: 'Already have an account? Sign in', newHere: 'New here? Create your player first, then you\'ll land right where this link points.', createPlayer: 'Create my player',
    step1: 'Account', step2: 'Player', step3: 'Self-rating',
    forgotTitle: 'Reset your password', forgotHint: 'We\'ll email you a 6-digit code.', sendCode: 'Send code', codeSent: 'If that email has an account, a code is on its way.',
    code: '6-digit code', setPassword: 'Set new password', resetDone: 'Password changed. Sign in with the new one.', backToLogin: 'Back to sign in'
  },

  home: {
    hello: 'Hi {name}', nextMatch: 'Next match', noMatch: 'No match scheduled yet', noMatchHint: 'The organizer will post the next one soon.',
    createMatch: 'Create a match', in: 'I\'m in', out: 'Can\'t make it', youreIn: 'You\'re in ✅', youreOut: 'You\'re out',
    waitlist: 'You\'re on the waitlist (#{n})', spots: '{n}/{cap} in', spotsLeft: '{n} spots left', full: 'Full', waiting: '{n} waiting', joinWaitlist: 'Join waitlist', onWaitlist: 'On the waitlist',
    seeTeams: 'See the teams', todo: 'To do', rateTitle: 'Rate {n} players from {place}', rateHint: 'About 30 seconds · other players never see it',
    pay: 'You owe {amount} for {place}', disputes: '{n} punctuality requests to review', needResult: 'Enter the result for {place}',
    pollOpen: 'Player of the Week vote is open', kickoffIn: 'Kick-off in {t}', startedAgo: 'Kicked off {t} ago', allDone: 'All caught up'
  },

  match: {
    cancelShort: 'Cancel', notifyTitle: 'Notify the group', notifyAsk: 'Ask who\'s in', notifyAskHint: 'Everyone who hasn\'t answered yet', notifySoon: 'Kick-off soon', notifySoonHint: 'Confirmed players', notifyMessage: 'Send a message', notifyMessageHint: 'Everyone in the match', notifyDetails: 'Email the details', notifyDetailsHint: 'Everyone in the match gets the place, time, map and teams', quickAdd: 'Favourites · tap to add as "in"', notifyPlaceholder: 'Your message…', notifySend: 'Send', notifySent: 'Sent to {n} people', notifyLast: 'Last sent {t} ago', notifyJustSent: 'Sent just now', notifyHow: 'Arrives as a phone notification and an email.', notifyWhatsapp: 'Post in the WhatsApp group', seen: 'Seen', notSeen: 'Not seen', noReplyTitle: 'Not answered yet',
    upcoming: 'Upcoming', past: 'Past', newMatch: 'New match', place: 'Place', mapLink: 'Map link', date: 'Date', time: 'Kick-off', capacity: 'Players', price: 'Price per player',
    create: 'Create match', creating: 'Creating…', created: 'Match created. Everyone has been notified.', none: 'No matches here yet', cancelled: 'Cancelled', completed: 'Full time',
    rank1: 'Winner', rank2: '2nd', rank3: '3rd', repeatWeekly: 'Repeat every week', repeatHint: 'Next week\'s match is created by itself at kick-off: same place, day and time.', repeats: 'Weekly', kickedOff: 'Kicked off · replies are closed', resultMissing: 'Result missing', resultMissingHint: 'Set the teams if needed, then enter the score in the Result tab.', resultPending: 'The result isn\'t in yet.', setTeamsFirst: 'Set the teams first (Teams tab), then enter the score here.', messages: 'From the organizer', msg_message: 'Message', msg_details: 'Match details sent', msg_ask: '“Are you in?” reminder', msg_soon: 'Kick-off reminder', onTimeBtn: 'On time', lateBtn: 'Late…', lateTitle: 'How many minutes late was {name}?', lateLabel: 'Minutes late (1–180)', lateInvalid: 'Enter a number of minutes from 1 to 180', checkinAfterHint: 'The match is over: mark each player on time or late.', potm: 'Player of the Match', potmText: '🏅 {name} is the Player of the Match at {place}! Congratulations 👏', nGoals: 'Goals: {n}', wonMatch: 'On the winning side', shareReply: 'Share reply link', shareRating: 'Share rating link', replyText: 'Are you in? Tap to answer:', rateText: 'Rate your teammates and vote for Player of the Match:', remindBtn: 'Remind those who haven\'t answered ({n})', addToCalendar: 'Add to calendar', directions: 'Directions', shareInvite: 'Share on WhatsApp', confirmed: 'Confirmed', waitlist: 'Waitlist', out: 'Out', noReply: 'No reply yet',
    tabPlayers: 'Players', tabTeams: 'Teams', tabCheckin: 'Check-in', tabResult: 'Result', tabMoney: 'Money',
    setStatus: 'Set reply for a player', addPlayer: 'Add a player', remove: 'Remove',
    makeTeams: 'Make teams', remake: 'Suggest again', option: 'Option {n}', balance: 'Balance {n}%', prefs: '{met}/{total} wishes met', noPrefs: 'No wishes',
    publish: 'Publish teams', published: 'Teams published', unpublished: 'Draft, only you can see it', saveDraft: 'Save draft', shareTeams: 'Share teams', teamsHidden: 'Teams aren\'t out yet',
    tapToSwap: 'Tap a player, then tap another to swap them', bench: 'Not in a team', needConfirmed: 'Need at least 2 confirmed players',
    teamA: 'Team A', teamB: 'Team B', strength: 'Avg {n}',
    arrived: 'Arrived', noShow: 'No-show', late: '{n} min late', onTime: 'On time', undo: 'Undo', checkinHint: 'Tap "Arrived" as people turn up. The time is saved automatically.',
    score: 'Score', scorers: 'Goals', saveResult: 'Save result', resultSaved: 'Result saved. Rating round started.', editResult: 'Edit result',
    paid: 'Paid', unpaid: 'Not paid', totalPaid: '{paid} of {total} paid',
    rateNow: 'Rate your teammates', ratedThanks: 'Thanks for rating!', ratingProgress: '{done}/{total} have rated', closeRatings: 'Close rating now', ratingsClosed: 'Ratings closed',
    mvp: 'MVP', youWereLate: 'You were marked {n} min late', youNoShow: 'You were marked as no-show', disputeSent: 'Request sent to the organizer',
    cancelMatch: 'Cancel match', deleteMatch: 'Delete match', deleteConfirm: 'Delete this match for everyone? This can\'t be undone.', cancelConfirm: 'Cancel this match? Everyone in it is told. If it was this week\'s last match, the week\'s awards start now.',
    weather: '{temp}° · {desc}', vs: 'VS', yourPayment: 'Your share: {amount}'
  },

  rate: {
    title: 'Rate your teammates', barsTitle: 'How the bars work', barsA: 'Each bar starts where this player stands now. Leave it as it is if this match was no different.', barsB: 'Move it up if he played better than that, or down if worse.', barsC: 'The gold line and photo show the best player in our group at that skill.', barTop: 'as good as the best', barHigh: 'close to the best', barMid: 'about halfway to the best', barLow: 'well below the best', noticeTitle: 'The organizer can see your ratings', noticeText: 'Other players never see who rated them or how. The organizer can see who gave which rating, including ratings about himself, and can ignore a vote he doesn\'t trust. Rate honestly: this keeps the ratings fair.', intro: 'Rate {n} players from {place}. Other players never see your answers. The organizer can see who gave which rating, including about himself, and can ignore a vote he doesn\'t trust.',
    playAgain: 'Happy to play with them again?', gkOptional: 'Saw them in goal?', mvpTitle: 'Who was the MVP?', mvpSkip: 'Skip MVP vote',
    submit: 'Send ratings', sending: 'Sending…', done: 'Done! Other players never see your answers. Ratings update when the round closes.', closed: 'Rating for this match is closed.', already: 'You already rated this match.',
    scale: { '1': 'Below', '2': 'Below', '3': 'Average', '4': 'Above', '5': 'Above' }, step: '{i} of {n}'
  },

  squad: { addNickname: 'Give a nickname', editNickname: 'Change nickname', removeNickname: 'Remove', nicknameFor: 'Your nickname for {name}', nicknameHint: 'Only you see your nicknames. Shared cards use real names.', title: 'Squad', search: 'Search players', all: 'All', sortOverall: 'Rating', sortGoals: 'Goals', sortName: 'Name', empty: 'No players found', recent: 'Recent matches', noRecent: 'No matches yet' },

  me: {
    rising: 'You\'re on the up!', characterHint: 'Your crest shows what you do best. It can change as you play.', level: 'Your level', levelHint: 'Only you see it. It shows your best this year, so a bad week won\'t take it away.', emails: 'Emails', emailsHint: 'Important updates by email too', setPassword: 'Add a password', deleteConfirmEmail: 'Type your email to delete your account',
    title: 'Me', ratingHow: 'How your rating is made', fromSelf: 'Your self-rating', fromPeers: 'Teammates ({n} people)', fromResults: 'Results', peersPending: 'Shown once 4 different people have rated you',
    adjustment: 'Organizer adjustment: {n}', punctuality: 'Punctuality', onTimeOf: 'On time {a} of last {b}', lateDrops: '{n} late drop-outs', noRecord: 'No check-ins yet',
    dispute: 'This is wrong', disputeNote: 'What happened?', sendDispute: 'Send to organizer', pending: 'Waiting for organizer', accepted: 'Corrected ✅', rejected: 'Kept by organizer',
    prefsTitle: 'Who you play with', prefsPrivate: 'Completely private. Only the team-maker uses this; nobody, including the organizer, can see who you picked.',
    playWith: 'Enjoy playing with (up to {n})', avoid: 'Prefer not to be teamed with (up to {n})', pick: 'Pick', prefsSaved: 'Saved privately',
    profile: 'Profile', photo: 'Change photo', uploading: 'Uploading…', selfRating: 'Self-rating',
    app: 'App', language: 'Language', theme: 'Theme', dark: 'Dark', light: 'Light', notifications: 'Notifications', notifOn: 'On', notifOff: 'Off', notifBlocked: 'Blocked in browser settings', notifUnsupported: 'Install the app to get notifications', notifUnconfigured: 'Not set up on the server yet', notifIos: 'On iPhone: tap Share → Add to Home Screen, then open the app from your Home Screen to turn these on', install: 'Install app',
    iosTitle: 'Install on your iPhone', iosOpenSafari: 'First open this page in Safari: iPhone only installs apps from there.', iosStep1: 'Tap the Share button in Safari\'s bar (if you don\'t see it, tap ••• first)', iosStep2: 'Scroll down and choose “Add to Home Screen”', iosStep3: 'Tap “Add”, then open the app from your Home Screen', installHint: 'On iPhone: Share → Add to Home Screen. On Android: menu → Install app.',
    account: 'Account', changePassword: 'Change password', currentPassword: 'Current password', feedback: 'Send feedback to the organizer', feedbackSent: 'Thanks! Sent.', logout: 'Sign out',
    deleteAccount: 'Delete my account', deleteHint: 'Deletes your account, photo, ratings and preferences. Past match scores stay, shown as "Former player". This can\'t be undone.', deleteConfirm: 'Type your password to delete your account'
  },

  org: {
    tab_hub: 'Organizer', tab_replies: 'Replies', tab_summary: 'Weekly summary', tab_announce: 'Announce', tile_replies: 'Replies today', tile_players: 'Players', tile_summary: 'Weekly summary', tile_announce: 'Announce an update', tile_ratings: 'Votes and ratings', tile_votes: 'Votes', tile_inbox: 'Inbox', tile_group: 'Invite and settings', needsYou: 'Needs you', missingResults: '{n} results missing', openRequests: '{n} punctuality requests', tab_today: 'Today', tab_players: 'Players', tab_group: 'Group', tab_inbox: 'Inbox', summary: 'Weekly summary', prevWeek: 'Previous week', nextWeek: 'Next week', sumMatches: 'Matches', sumWaited: '{n} on the waitlist', sumNoMatches: 'No matches this week.', sumPlayed: 'Who played', sumMissed: 'Didn\'t play:', sumPunctuality: 'Punctuality', sumLate: 'Late (minutes):', sumLateDrops: 'Dropped out in the last 24 hours:', sumRatings: 'Rating rounds', sumRated: '{a} of {b} rated', sumNone: 'None this week.', sumLevels: 'Level changes', sumNext: 'Coming up', sumNoNext: 'No match planned yet.', sumNew: 'New members:', sumFeedback: '{n} new feedback messages.', summaryHint: 'This week updates live as matches are played and rated. The full week is sent to you every Saturday morning as a notification and an email.', sumLive: 'Live · this week so far', sumNobody: 'nobody', filter_all: 'All', filter_notifOff: 'Notifications off', filter_emailOff: 'Emails off', filter_inactive: 'Not seen in 30 days', organizer: 'Organizer', emailOff: 'Emails off', late: 'Late', lateDrop: 'Late drop', noneHere: 'Nobody here.', membersHint: 'Most recently active first. The bell and envelope are greyed out when notifications or emails are off.', usage: 'App usage', usageHint: 'Last {n} matches. Counts only, never anyone\'s answers.', active7: 'Active this week', active30: 'Active this month', pushOn: 'Notifications on', emailOn: 'Emails on', pushSetupMissing: 'Phone notifications aren\'t set up on the server (add the VAPID keys on Render).', emailSetupMissing: 'Emails aren\'t set up on the server (add BREVO_API_KEY and EMAIL_FROM on Render).', testPush: 'Send me a test notification', testPushSent: 'Test notification sent to your phone', replyRate: 'Reply to matches', seenRate: 'Open the match', ratingRate: 'Finish ratings', pollTurnout: 'Vote in polls', lastSeen: 'Active {t} ago', activeNow: 'Active now', neverSeen: 'Not active yet', repliedOf: 'Replied to {a} of the last {b} matches', google: 'Google',
    title: 'Organizer', invite: 'Invite link', inviteHint: 'Anyone with this link can join. Reset it if it leaks.', resetInvite: 'Reset link', resetConfirm: 'The old link will stop working. Continue?',
    inviteMessage: 'Join our 5-a-side group: {link}',
    settings: 'Group settings', groupName: 'Group name', grace: 'Grace period before "late" (minutes)', defaultCapacity: 'Default players per match', defaultPrice: 'Default price per player', currency: 'Currency', ratingWindow: 'Rating round length (hours)',
    requests: 'Punctuality requests', noRequests: 'No open requests', accept: 'Accept', reject: 'Reject',
    unpaid: 'Who owes money', noUnpaid: 'Everyone has paid', members: 'Members ({n})', concern: 'A few people aren\'t enjoying games with this player',
    adjust: 'Rating adjustment', adjustHint: 'Small correction, up to 5 points either way. Fades over 5 matches. The player sees the number, not your reason.',
    reason: 'Reason', reasons: { injury_return: 'Coming back from injury', new_player: 'New, ratings haven\'t caught up yet', plays_differently: 'Plays differently than ratings show' },
    history: 'History', removeMember: 'Remove from group', removeConfirm: 'Remove {name}? Their account and ratings are deleted.', call: 'Call', whatsapp: 'WhatsApp', noPhone: 'No phone shared',
    feedback: 'Feedback', noFeedback: 'No feedback yet', autoReminders: 'Automatic reminders', autoRemindersHint: 'Everyone gets a reminder the day before; confirmed players get one about 2 hours before kick-off.', testEmail: 'Send me a test email', testEmailHint: 'Checks that emails from the app actually arrive.', testEmailSent: 'Test email sent to {to}. Check your inbox (and spam).', replies: 'Replies', noReplies: 'No replies yet', isNew: 'new', wasBefore: 'was: {x}', showAll: 'Show all ({n})', repliesHint: 'Replies from the last 24 hours; older ones drop off by themselves. New replies reach your phone, grouped at most every 15 minutes; a changed answer comes at once.', level: 'Level', levelAuto: 'Automatic', levelLocked: 'Set by you', levelHint: 'Tap a level to hold this player there. Only you see levels; players see their character.', release: 'Release: let results decide again', report: 'Rating report', addFavorite: 'Add to favourites', removeFavorite: 'Remove from favourites'
  },

  poll: {
    weekDates: '{from} – {to}', voteWindow: 'Vote: {from} → {to}', whyTitle: 'Why they made the team (only you see this)', whySkills: 'Teammates rated them above average in {skills}', whyGoals: '{n} goals', whyGoal: '1 goal', whyPlayed: 'played {n} of {of}, won {w}', whyHint: 'From teammates\' answers that week, as averages. Nobody\'s single answer shows.',
    tabNow: 'This week', tabHistory: 'History', liveTeam: 'Team of the Week so far', liveTeamMonth: 'Team of the Month so far', liveChip: 'Live', finalChip: 'Final', openChip: 'Vote open', winnerChip: 'Winner', afterMatches: 'After {n} matches · final on Friday', afterMatchesMonth: 'After {n} matches this month · players need {min} to be in', closesIn: 'Closes in {t}', noHistory: 'Nothing here yet.', weekOf: 'Week of {d}', teamMonth: 'Team of the Month', notYet: 'Not enough rated matches yet.', shareText: 'Share as a message', autoPicked: 'Picked from teammates\' ratings', voteOne: '1 vote', voteMany: '{n} votes', points: '{n} pts', cantVote: 'Only players who played at least {n} of these matches can vote. You played {played}.', yourWeight: 'Your vote counts {w}: it\'s weighted by the matches you played.', turnout: '{a} of {b} have voted', votedList: 'Voted:', notVotedList: 'Not yet:', turnoutHint: 'Only you see this. Nobody, including you, sees who voted for whom.', title: 'Vote', subtitle: 'Vote for the standout players. One go per poll.', live: 'Live', closed: 'Closed', weekly: 'Player of the Week', monthly: 'Player of the Month', team: 'Team of the Week',
    votes: '{n} votes', tapThenConfirm: 'Tap a player, then confirm', yourPick: 'Your pick', confirmVote: 'Confirm vote', voted: 'Your vote is in. Results update live.',
    you: 'You', winner: 'Winner', rating: 'rating', none: 'No vote open right now', noneHint: 'You\'ll get a notification when one opens.',
    start: 'Start {type}', startEarly: 'Start early', progress: '{done}/{need} matches', pickUpTo: 'Tap up to {n} players, then confirm', pickedCount: '{n} of {max} picked', congrats: 'Congratulations, {name}!', congratsSub: 'Voted {title} by your teammates', shareCard: 'Share the card', shareVote: 'Share vote link', voteText: 'Vote for {title}:', congratsText: '🏆 {name} is our {title}! Congratulations 👏', teamText: '⭐ Our {title}: {names}. Congratulations 👏', endPoll: 'End poll & crown winner', keepOpen: 'Keep open', yesEnd: 'Yes, end it', waking: 'Waking the server up… this can take up to a minute.'
  },

  awards: { duo: 'Best duo', duoRecord: '{w} wins in {n} matches together', duoNone: 'No pair has played 5 matches together yet.', share: 'Share as a message', title: 'Awards', heading: 'Season awards', month: 'This month', season: 'This season', all: 'All time', scorers: 'Top scorers', mvps: 'Player of the Match', attendance: 'Best attendance', goals: 'Goals', wins: 'Times', ofMatches: '{n} of {total}', matches: '{n} matches played', empty: 'No finished matches in this period yet.', none: 'Nobody yet', shareText: '🏆 {group}: our awards table ({period})' },

  style: { rocket: 'The Rocket', finisher: 'The Finisher', playmaker: 'The Playmaker', wall: 'The Wall', engine: 'The Powerhouse', keeper: 'The Keeper', falcon: 'The Sniper', panther: 'The Phantom', wolf: 'The Hunter', tiger: 'The Predator', owl: 'The Reader', bear: 'The Fortress', lion: 'The Captain', greyhound: 'The Chaser', buffalo: 'The Charger', shark: 'The Hammer', orca: 'The Maestro' },
  level: { '1': 'Prospect', '2': 'Regular', '3': 'Core', '4': 'Elite', '5': 'Legend' },
  rateHint: { pace: 'Beating people, getting back fast', attack: 'Dangerous runs and shots, not only goals', passing: 'Counts the pass that made the chance, not only the assist', defence: 'Tackles, blocks, tracking back', physical: 'Strength: winning duels, holding people off', goalkeeping: 'Saves and bravery when in goal' },
  styleHint: { rocket: 'Leaves everyone behind', finisher: 'One chance is enough', playmaker: 'Sees the pass first', wall: 'Nobody gets past', engine: 'Wins every battle', keeper: 'Nothing goes in', falcon: 'Fast and sharp in front of goal', panther: 'Quick, smooth and hard to read', wolf: 'Hunts with the whole team', tiger: 'Strong and hungry up front', owl: 'Reads the game before it happens', bear: 'Big, solid and tough to move', lion: 'Strong at everything', greyhound: 'Quick to the ball, quicker back', buffalo: 'Runs through everything', shark: 'Smells the goal and strikes', orca: 'Strong, smart and hunts as a team' },
  report: { title: 'Rating report', pdf: 'Save as PDF', level: 'Level {n}', record: '{m} played · {w} won · {d} drawn · {l} lost', about: 'Newest first. Changes are exact from the day this report arrived; older matches only list what happened. Players never see who rated them.', made: 'Made on {date}.', youSet: 'You set level {n}', levelWhy: 'You locked the player to this level.', resultW: 'Won {score}', resultD: 'Drew {score}', resultL: 'Lost {score}', goals: 'Goals: {n} (shown for context, goals don\'t change ratings)', mvp: 'Voted Player of the Match (doesn\'t change ratings)', earlier: 'Played before changes were recorded.', resultUp: 'The result pushed the rating up by about {n}', resultDown: 'The result pushed the rating down by about {n}', peerNew: 'Teammates ({n}) now average {to} for {skill}', peerUp: 'Teammates ({n}) rate {skill} higher: {from} → {to}', peerDown: 'Teammates ({n}) rate {skill} lower: {from} → {to}', peerNone: 'No change from teammate ratings to show (needs at least 4 raters).', capped: 'Limited to 3 points for one match.', empty: 'No matches yet.' },

  prog: { title: 'My progress', teaser: 'Your level, streaks and best partner. Only you see it.', private: 'Only you see this page. Your level shows your best this year, so it never goes down.', streaks: 'Streaks', attendanceStreak: 'Matches in a row', unbeatenStreak: 'Unbeaten in a row', best: 'Best: {n}', season: 'This season', played: 'Played', duo: 'Your best duo', partner: 'Your most frequent team-mate', together: '{n} matches together · won {w}', milestones: 'Levels reached this year', noMilestones: 'Your first matches will show here.', crests: 'Crests you\'ve had' },
  pager: { label: 'Pages', prev: 'Previous page', next: 'Next page', page: 'Page {n}' },
  cal: { title: 'Calendar', prev: 'Previous month', next: 'Next month', coming: 'Coming up', played: 'Played', none: 'No match on this day', add: 'New match on this day', matches: '{n} matches' },

  info: {
    everything: 'Everything',
    open: 'What is this?', gotIt: 'Got it',
    crests: { title: 'What the crests mean', text: 'A crest shows what a player does best, as seen by teammates: one skill, or two that stand out together, or everything for the Lion. Every crest is a strength. It can change as you play.' },
    levels: { title: 'The five levels', text: 'The shield grows with the level: a plain iron shield, then bronze wings, silver wings with a laurel, gold with a star above, and a crown with emerald for Legend. Each level has three steps (I, II, III), shown by 1 to 3 stars on top. You only see your own, and teammates can\'t see it. It shows your best this year, so it never drops.' },
    home: { title: 'Home', text: 'Your next match and what you still need to do.\nTap "I\'m in" or "Can\'t make it". You can change your answer until kick-off.\nIf the match is full, join the waitlist. When someone drops out, the first person waiting gets the spot and a notification.\nThe calendar icon shows all matches.' },
    matches: { title: 'Matches', text: 'Upcoming: matches you can still answer.\nPast: results and matches that already started.\nTap a match for players, teams and result.\nThe calendar icon shows all matches by month.' },
    match: { title: 'Match', text: 'Players: who is in, who is waiting and who can\'t come.\nOn the waitlist, the number shows your turn. You move up by yourself when a spot opens.\nAnswers close at kick-off.\nDropping out less than 24 hours before the match is noted in your punctuality.\nAfter the match you rate a few teammates and vote for the Player of the Match.' },
    calendar: { title: 'Calendar', text: 'Green dot: a match is coming. Grey dot: already started or played. Red dot: cancelled.\nTap a day to see its matches, then tap a match to open it.\nUse the arrows to change the month.\nOnly the organizer can add matches.' },
    squad: { title: 'Squad', text: 'Everyone in the group. Search, or filter by position.\nTap a player for their card and matches. You can give them a nickname that only you see.' },
    player: { title: 'Player card', text: 'What this player does best, with matches, goals and Player of the Match awards.\nW is a win, D is a draw, L is a loss.\nA nickname is only seen by you.' },
    awards: { title: 'Awards', text: 'Top scorers, Player of the Match wins, best attendance and the best duo (best win rate after 5 matches together).\nChoose this month, this season or all time. A season is one calendar year.\nGoals and awards don\'t change anyone\'s level.' },
    vote: { title: 'Vote', text: 'Team of the Week builds up live after every match from teammates\' ratings. On Friday (the rest day) it\'s final and the Player of the Week vote opens for 24 hours.\nWinners stay on This week for 24 hours, then move to History. In History, tap a row to see who won and share it again.\nThe same happens for the month on the 1st: Team of the Month and Player of the Month need 6 matches played that month.\nWho can vote: at least 1 of the week\'s matches, or 6 of the month\'s. Votes count by matches played, so results show points.\nNobody can see who you voted for, and none of this changes ratings.' },
    me: { title: 'Me', text: 'Your card, punctuality, wishes and settings. "My progress" shows your streaks and best partner.\nYour level comes mostly from teammates\' ratings, plus a bonus for coming to matches. Team results count a little. Goals don\'t count.\nIt rises at most 3 points per match and falls at most 3 per week.\nGoalkeeping starts in the middle for everyone and moves slowly with teammates\' ratings.' },
    rate: { title: 'Rating teammates', text: 'For each skill, say if the player was below, at or above the group\'s average. Each answer moves a skill only a little.\nOther players never see your answers. The organizer can see who gave which rating, including about himself, and can ignore a vote he doesn\'t trust.\nRate all the work you saw: defending and the pass that made the chance, not only goals.\nThe line under each skill tells you what to look for.' },
    organizer: { title: 'Organizer', text: 'The hub shows what needs you first (missing results, requests), then one tile per area with its number. Tap a tile to open it; Back returns to the hub.\nReplies: the last 24 hours. A circled arrow means someone changed their answer.\nPlayers: most recently active first, with filters for notifications and emails. Tap a player to set their level or open the rating report.\nIn each vote you can see who voted and who hasn\'t, never for whom.' },
    report: { title: 'Rating report', text: 'Why a player\'s rating went up or down, newest first.\nTeammate changes show only with 4 or more raters, as an average.\n"Save as PDF" includes every page.' }
  },

  time: { now: 'now', min: '{n}m', hour: '{n}h', day: '{n}d' },

  errors: { network: 'Can\'t reach the server. Check your connection.', session: 'Please sign in again.' }
};

export type Dict = typeof en;
