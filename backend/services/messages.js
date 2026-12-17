/**
 * Everything the server tells people (phone, inbox and email), in each person's language.
 * A sender passes { key, vars, url } and the text is written per person (see localize).
 * Text the organizer types (notes) is sent as written. Arabic matches the app's: casual Egyptian.
 */

const zone = () => process.env.TZ_DISPLAY || 'Africa/Cairo';

/** "Sat 20 Dec, 8:00 pm" in English, the same in Arabic (as the app writes dates). */
export const formatWhen = (d, lang = 'en') => new Date(d).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone()
});

const withNote = (text, note) => (note ? `${text}\n${note}` : text);
const rating = (n) => (n / 10).toFixed(1);

const en = {
    newMatch: ({ place, kickoff }, w) => ({ title: 'New match ⚽', body: `${place} · ${w(kickoff)}. Are you in?` }),
    youreIn: ({ place, kickoff }, w) => ({ title: "You're in! ⚽", body: `A spot opened up for ${place}, ${w(kickoff)}. You're off the waitlist.` }),
    kickoffSoon: ({ place, kickoff, note }, w) => ({ title: `⏱ Kick-off soon: ${w(kickoff)}`, body: withNote(`${place}. Don't be late!`, note) }),
    reminderIn: ({ place, kickoff }, w) => ({ title: `⚽ Reminder: ${place} · ${w(kickoff)}`, body: "You're in. See you there!" }),
    reminderWaitlist: ({ place, kickoff }, w) => ({ title: `⚽ Reminder: ${place} · ${w(kickoff)}`, body: "You're on the waitlist. We'll tell you if a spot opens." }),
    reminderUndecided: ({ place, kickoff, confirmed, capacity }, w) => ({ title: `⚽ Reminder: ${place} · ${w(kickoff)}`, body: `${confirmed}/${capacity} in so far. Are you in? Tap to answer.` }),
    ask: ({ place, kickoff, note }, w) => ({ title: `⚽ ${place} · ${w(kickoff)}`, body: withNote('Are you in? Tap to answer.', note) }),
    remind: ({ place, kickoff, note }, w) => ({ title: `⚽ ${place} · ${w(kickoff)}`, body: withNote("You haven't answered yet. Are you in?", note) }),
    organizerMessage: ({ place, kickoff, note }, w) => ({ title: `📣 ${place} · ${w(kickoff)}`, body: note || 'Message from the organizer.' }),
    details: ({ place, kickoff, confirmed, capacity, mapUrl, teamA, teamB, note }, w) => ({
        title: `⚽ Match details: ${place}`,
        body: [`📍 ${place}`, `🕒 ${w(kickoff)}`, `👥 ${confirmed}/${capacity} confirmed`, ...(mapUrl ? [`🗺 ${mapUrl}`] : []),
            ...(teamA ? ['', `🔴 Team A: ${teamA}`, `🔵 Team B: ${teamB}`] : []), ...(note ? ['', note] : [])].join('\n')
    }),
    cancelled: ({ place, kickoff }, w) => ({ title: 'Match cancelled', body: `${place} · ${w(kickoff)} is off.` }),
    changed: ({ place, kickoff }, w) => ({ title: 'Match changed', body: `Now ${w(kickoff)} at ${place}.` }),
    teamsOut: ({ place }) => ({ title: 'Teams are out 👕', body: `See your team for ${place}.` }),
    teamChanged: ({ place }) => ({ title: 'Your team changed 👕', body: `Check the new teams for ${place}.` }),
    rateTeammates: () => ({ title: 'Rate your teammates', body: 'Takes about a minute. Your answers stay anonymous.' }),
    voteReminder: () => ({ title: 'Your teammates are waiting for your votes', body: 'Voting closes soon. Your answers stay anonymous.' }),
    ratingUp: ({ from, to }) => ({ title: `Your rating is now ${rating(to)}`, body: from === null ? '' : `It was ${rating(from)}.` }),
    potm: ({ place }) => ({ title: "You're Player of the Match 🏅", body: `Your teammates rated you the best at ${place}. Tap to see your card.` }),
    kudos: ({ place }) => ({ title: 'You got kudos 👏', body: `A team-mate sent you a sticker for ${place}.` }),
    enterResult: ({ place, kickoff }, w) => ({ title: `📝 Enter the result: ${place}`, body: `${w(kickoff)}. Add the score so the history and ratings stay complete.` }),
    testPush: () => ({ title: 'Test notification ✅', body: 'Notifications from the app are working.' })
};

const ar = {
    newMatch: ({ place, kickoff }, w) => ({ title: 'ماتش جديد ⚽', body: `${place} · ${w(kickoff)}. جاي؟` }),
    youreIn: ({ place, kickoff }, w) => ({ title: 'إنت في الماتش! ⚽', body: `فيه مكان فضي في ${place}، ${w(kickoff)}. خرجت من قائمة الانتظار.` }),
    kickoffSoon: ({ place, kickoff, note }, w) => ({ title: `⏱ الماتش قرّب: ${w(kickoff)}`, body: withNote(`${place}. متتأخرش!`, note) }),
    reminderIn: ({ place, kickoff }, w) => ({ title: `⚽ تذكير: ${place} · ${w(kickoff)}`, body: 'إنت مؤكد. نشوفك هناك!' }),
    reminderWaitlist: ({ place, kickoff }, w) => ({ title: `⚽ تذكير: ${place} · ${w(kickoff)}`, body: 'إنت في قائمة الانتظار. هنقولك لو مكان فضي.' }),
    reminderUndecided: ({ place, kickoff, confirmed, capacity }, w) => ({ title: `⚽ تذكير: ${place} · ${w(kickoff)}`, body: `${confirmed}/${capacity} مؤكدين لحد دلوقتي. جاي؟ اضغط ورد.` }),
    ask: ({ place, kickoff, note }, w) => ({ title: `⚽ ${place} · ${w(kickoff)}`, body: withNote('جاي؟ اضغط ورد.', note) }),
    remind: ({ place, kickoff, note }, w) => ({ title: `⚽ ${place} · ${w(kickoff)}`, body: withNote('لسه مردتش. جاي؟', note) }),
    organizerMessage: ({ place, kickoff, note }, w) => ({ title: `📣 ${place} · ${w(kickoff)}`, body: note || 'رسالة من المنظم.' }),
    details: ({ place, kickoff, confirmed, capacity, mapUrl, teamA, teamB, note }, w) => ({
        title: `⚽ تفاصيل الماتش: ${place}`,
        body: [`📍 ${place}`, `🕒 ${w(kickoff)}`, `👥 ${confirmed}/${capacity} مؤكدين`, ...(mapUrl ? [`🗺 ${mapUrl}`] : []),
            ...(teamA ? ['', `🔴 الفريق أ: ${teamA}`, `🔵 الفريق ب: ${teamB}`] : []), ...(note ? ['', note] : [])].join('\n')
    }),
    cancelled: ({ place, kickoff }, w) => ({ title: 'الماتش اتلغى', body: `${place} · ${w(kickoff)} اتلغى.` }),
    changed: ({ place, kickoff }, w) => ({ title: 'الماتش اتغير', body: `بقى ${w(kickoff)} في ${place}.` }),
    teamsOut: ({ place }) => ({ title: 'الفرق نزلت 👕', body: `شوف فريقك في ${place}.` }),
    teamChanged: ({ place }) => ({ title: 'فريقك اتغير 👕', body: `شوف الفرق الجديدة في ${place}.` }),
    rateTeammates: () => ({ title: 'قيّم زمايلك', body: 'حوالي دقيقة. إجاباتك مش هتبان لحد.' }),
    voteReminder: () => ({ title: 'زمايلك مستنيين تقييمك', body: 'التصويت هيقفل قريب. إجاباتك مش هتبان لحد.' }),
    ratingUp: ({ from, to }) => ({ title: `تقييمك بقى ${rating(to)}`, body: from === null ? '' : `كان ${rating(from)}.` }),
    potm: ({ place }) => ({ title: 'إنت رجل الماتش 🏅', body: `زمايلك قيّموك الأحسن في ${place}. اضغط وشوف الكارت بتاعك.` }),
    kudos: ({ place }) => ({ title: 'جالك تقدير 👏', body: `زميل بعتلك ملصق في ماتش ${place}.` }),
    enterResult: ({ place, kickoff }, w) => ({ title: `📝 سجّل النتيجة: ${place}`, body: `${w(kickoff)}. ضيف النتيجة عشان السجل والتقييمات تفضل كاملة.` }),
    testPush: () => ({ title: 'إشعار تجريبي ✅', body: 'إشعارات التطبيق شغالة.' })
};

/** The organizer's reply alerts: the labels for each list, and the lines of a changed answer. */
const LABELS = {
    en: { confirmed: 'In', waitlist: 'Waitlist', out: "Can't make it", none: 'No answer' },
    ar: { confirmed: 'جاي', waitlist: 'الانتظار', out: 'معتذر', none: 'من غير رد' }
};
const ALERTS = {
    en: { movedUp: 'Moved up from the waitlist', checkTeams: 'Check the teams', list: ', ' },
    ar: { movedUp: 'طلع من قائمة الانتظار', checkTeams: 'راجع الفرق', list: '، ' }
};
for (const [lang, texts] of [['en', en], ['ar', ar]]) {
    const L = LABELS[lang];
    const A = ALERTS[lang];
    const head = ({ confirmed, capacity, place }) => `${confirmed}/${capacity} ${lang === 'ar' ? 'مؤكدين' : 'in'} · ${place}`;
    // groups: [{ list: 'confirmed'|'waitlist'|'out', names: [...] }]
    texts.replyAlert = (v) => ({ title: `⚽ ${head(v)}`, body: v.groups.map(g => `${L[g.list]}: ${g.names.join(A.list)}`).join(' · ') });
    // change: { who, from, to } or null; promoted: [names]; checkTeams: boolean
    texts.changeAlert = (v) => ({
        title: `🔄 ${head(v)}`,
        body: [v.change && `${v.change.who}: ${L[v.change.from]} → ${L[v.change.to] || L.none}`,
            v.promoted.length && `${A.movedUp}: ${v.promoted.join(A.list)}`,
            v.checkTeams && A.checkTeams].filter(Boolean).join(' · ')
    });
}

export const MESSAGES = { en, ar };

/** The text of a message for one person. A message without a key is already written (sent as is). */
export const localize = (message, lang) => {
    if (!message.key) return message;
    const texts = MESSAGES[lang] || en;
    return { ...texts[message.key](message.vars || {}, (d) => formatWhen(d, texts === ar ? 'ar' : 'en')), url: message.url };
};

/** The words around a notification email, and the password-reset email. */
export const EMAIL = {
    en: { hi: (name) => `Hi ${name},`, open: 'Open the app', off: 'You can turn these emails off in the app: Me → App → Emails.',
        resetSubject: (code) => `Your password reset code: ${code}`, resetIntro: 'Your password reset code is:', resetNote: "It expires in 15 minutes. If you didn't ask for this, ignore this email." },
    ar: { hi: (name) => `أهلاً ${name}،`, open: 'افتح التطبيق', off: 'تقدر توقف الإيميلات دي من التطبيق: حسابي ← التطبيق ← البريد الإلكتروني.',
        resetSubject: (code) => `كود تغيير كلمة السر: ${code}`, resetIntro: 'كود تغيير كلمة السر بتاعك:', resetNote: 'الكود بينتهي بعد 15 دقيقة. لو مش إنت اللي طلبته، تجاهل الإيميل ده.' }
};
