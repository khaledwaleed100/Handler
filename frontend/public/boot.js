// Runs before the app loads: applies the saved theme and language so the first paint is
// already correct, locks zoom in the installed app, and drives the loading screen.
(function () {
  var lang = 'en';
  try {
    // Saved choice first; otherwise follow the phone's own light/dark setting.
    var theme = localStorage.getItem('theme');
    if (!theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) theme = 'light';
    if (theme === 'light') document.documentElement.classList.remove('dark');
    lang = localStorage.getItem('lang') || ((navigator.language || '').indexOf('ar') === 0 ? 'ar' : 'en');
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  } catch (e) { /* storage blocked */ }

  // Installed (Home Screen) app: behave like a native app, no pinch or double-tap zoom.
  // In a normal browser tab, zoom stays available for people who need it.
  if (navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)) {
    document.documentElement.classList.add('standalone');
    var viewport = document.querySelector('meta[name="viewport"]');
    // The installed app draws under the status bar and home indicator (the page reads the safe-area insets).
    if (viewport) viewport.setAttribute('content', viewport.getAttribute('content') + ', viewport-fit=cover, maximum-scale=1, user-scalable=no');
    // iPhone ignores the line above, so stop the pinch gesture itself.
    ['gesturestart', 'gesturechange'].forEach(function (name) {
      document.addEventListener(name, function (e) { e.preventDefault(); }, { passive: false });
    });
  }

  // ── Loading screen: the empty logo fills with colour, then welcomes you ──
  var TEXT = lang === 'ar'
    ? { skip: 'تابع بالبيانات المحفوظة', steps: [[0, 'جارٍ التحميل…'], [4000, 'جارٍ تشغيل السيرفر…'], [15000, 'السيرفر المجاني بيصحى بعد الخمول، لحظات…'], [35000, 'قربنا خلاص…']] }
    : { skip: 'Continue with saved data', steps: [[0, 'Loading…'], [4000, 'Waking the server up…'], [15000, 'Free servers nap when nobody uses them. Nearly awake…'], [35000, 'Almost there…']] };
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var el, state = null;

  function find(id) { return document.getElementById(id); }

  function paint(p) {
    state.p = p;
    // The wave's surface goes from just under the logo (270) to just above it (-20).
    var y = 270 - (290 * p) / 100;
    var drift = still ? 0 : -((Date.now() / 12) % 128);
    find('splash-wave-path').setAttribute('transform', 'translate(' + drift + ' ' + y + ')');
    find('splash-pct').textContent = Math.round(p) + '%';
  }

  function frame() {
    if (!state) return;
    var now = Date.now();
    var t = now - state.began;
    if (state.finishing) {
      var k = Math.min(1, (now - state.finishing) / (still ? 1 : 450));
      paint(state.from + (100 - state.from) * k);
      if (k >= 1 && !state.welcomed) welcome();
    } else {
      // A sleeping server can't report progress: follow the usual wake-up time, never reaching 100%.
      paint(Math.max(state.p, 95 * (1 - Math.exp(-t / 14000))));
      for (var i = TEXT.steps.length - 1; i >= 0; i--) {
        if (t >= TEXT.steps[i][0]) {
          if (find('splash-text').textContent !== TEXT.steps[i][1]) find('splash-text').textContent = TEXT.steps[i][1];
          break;
        }
      }
      // After a few seconds, offer the saved screens (only if the app is already there behind).
      var root = document.querySelector('app-root');
      if ((state.again || t > 6000) && root && root.childNodes.length) find('splash-skip').hidden = false;
    }
    if (state) requestAnimationFrame(frame);
  }

  function welcome() {
    state.welcomed = true;
    if (!state.greeting) { hide(); return; }
    find('splash-title').textContent = state.greeting;
    find('splash-text').textContent = '';
    el.classList.add('welcome');
    setTimeout(hide, 800);
  }

  function hide() {
    if (!state) return;
    state = null;
    el.classList.add('gone');
    setTimeout(function () { if (!state) el.style.display = 'none'; }, 300);
  }

  function show(again) {
    el = find('splash');
    if (!el || state) return;
    state = { began: Date.now(), p: 0, again: !!again };
    el.style.display = '';
    el.classList.remove('gone', 'welcome');
    // The page has a <base> tag, so point the fill's mask at this exact page.
    var here = location.pathname + location.search;
    find('splash-colour').setAttribute('clip-path', 'url(' + here + '#splash-wave)');
    find('splash-tile').setAttribute('fill', 'url(' + here + '#splash-green)');
    find('splash-title').textContent = 'The Handler';
    find('splash-skip').textContent = TEXT.skip;
    find('splash-skip').hidden = true;
    requestAnimationFrame(frame);
  }

  /** The app is ready: fill to the top, greet (if a greeting is given), then fade away. */
  function done(greeting) {
    if (!state || state.finishing) return;
    state.finishing = Date.now();
    state.from = state.p;
    state.greeting = greeting || '';
    find('splash-skip').hidden = true;
    // Drawing frames pause in a hidden tab: make sure the screen still goes away.
    var mine = state;
    setTimeout(function () { if (state === mine && !mine.welcomed) welcome(); }, 900);
  }

  // ── When to cover and greet ──
  // After 8 hours or more away: the loading screen at once, then "Welcome back".
  // A quick refresh or a short break: straight to the app, and the screen only if it's slow.
  var AWAY_MS = 8 * 3600 * 1000;
  var QUICK_WAIT_MS = 1000;
  var SEEN = 'lastSeen';
  var owed = false; // away long enough: a greeting is due
  var pending = null; // the app was ready before this page finished loading
  var slowTimer = 0;

  function lastSeen() {
    try { return Number(localStorage.getItem(SEEN)) || 0; } catch (e) { return 0; }
  }

  /** Notes that the app is in use. Never erases a long absence before it has been greeted. */
  function seen() {
    var before = lastSeen();
    if (before && Date.now() - before >= AWAY_MS) owed = true;
    if (owed) return;
    try { localStorage.setItem(SEEN, String(Date.now())); } catch (e) { /* storage blocked */ }
  }

  function settle() {
    owed = false;
    seen_now();
  }

  function seen_now() {
    try { localStorage.setItem(SEEN, String(Date.now())); } catch (e) { /* storage blocked */ }
  }

  owed = !lastSeen() || Date.now() - lastSeen() >= AWAY_MS;
  if (!owed) {
    document.documentElement.classList.add('quick');
    seen_now();
  }

  window.handlerSplash = {
    show: function () { document.documentElement.classList.remove('quick'); show(true); },
    done: function (greeting) {
      clearTimeout(slowTimer);
      if (!el && !state) { pending = greeting || ''; return; }
      var greet = owed ? greeting : '';
      settle();
      done(greet);
    },
    greet: function (greeting) {
      if (!owed) { seen(); if (!owed) return; }
      settle();
      if (!greeting) return;
      document.documentElement.classList.remove('quick');
      show(false);
      done(greeting);
    }
  };

  document.addEventListener('visibilitychange', seen);
  window.addEventListener('pagehide', seen);
  setInterval(function () { if (!document.hidden) seen(); }, 60000);

  document.addEventListener('DOMContentLoaded', function () {
    var skip = find('splash-skip');
    if (skip) skip.addEventListener('click', hide);
    el = find('splash');
    if (owed) show(false);
    else slowTimer = setTimeout(function () { document.documentElement.classList.remove('quick'); show(false); }, QUICK_WAIT_MS);
    if (pending !== null) window.handlerSplash.done(pending);
  });
})();
