/**
 * Layout audit: paste into the browser console (or run it with the browser tool) on any screen of the app.
 * It looks for the kinds of problems seen by eye: the page scrolling sideways, things pushed off the screen,
 * text that is cut off, neighbouring items overlapping, buttons too small to press, and content hidden
 * behind the bottom bar. Returns a short report; nothing on the page is changed (it scrolls and scrolls back).
 *
 *   JSON.stringify(layoutAudit())
 */
function layoutAudit() {
  const vw = innerWidth;
  const skip = (el) => el.closest('.backdrop, .sr-only, .ptr, #splash, .skeleton, [aria-hidden="true"]:not(svg)');
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const cs = getComputedStyle(el);
    return cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 ? null : r;
  };
  const label = (el) => {
    const text = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + cls + (text ? ` "${text}"` : '');
  };
  const clippedByAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (o.overflowX !== 'visible' || o.position === 'fixed') return true;
    }
    return false;
  };
  const els = [...document.querySelectorAll('body *')].filter(el => !skip(el) && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && el.tagName !== 'PATH' && !(el.parentElement && el.parentElement.closest('svg')));
  const out = { path: location.pathname + location.search, w: vw, sideways: Math.max(0, document.documentElement.scrollWidth - vw), pushed: [], clipped: [], ellipsis: [], overlap: [], small: [], behindBar: 0 };
  const add = (list, v) => { if (list.length < 8 && !list.includes(v)) list.push(v); };

  for (const el of els) {
    const r = shown(el);
    if (!r) continue;
    const cs = getComputedStyle(el);
    // Pushed off the screen sideways (and not inside something that scrolls or clips on purpose).
    if ((r.right > vw + 1 || r.left < -1) && cs.position !== 'fixed' && !clippedByAncestor(el)) add(out.pushed, `${label(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    // Text cut off by its own box.
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (hasText && (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) {
      add(cs.textOverflow === 'ellipsis' ? out.ellipsis : out.clipped, `${label(el)} (${el.clientWidth}px of ${el.scrollWidth}px)`);
    }
    // Buttons and links that are too small to press comfortably.
    if (/^(BUTTON|A)$/.test(el.tagName) && (r.height < 28 || r.width < 28) && (el.innerText || '').trim().length < 40 && !el.closest('.chip, .badge-grid, .medal-btn')) {
      add(out.small, `${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  // Neighbours that overlap each other (in-flow siblings only).
  for (const parent of new Set(els.map(e => e.parentElement))) {
    if (!parent || parent === document.body) continue;
    const kids = [...parent.children].filter(k => !skip(k) && shown(k) && !/^(absolute|fixed|sticky)$/.test(getComputedStyle(k).position) && getComputedStyle(k).display !== 'contents' && getComputedStyle(k).display !== 'inline');
    if (kids.length < 2 || kids.length > 40) continue;
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
        const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left), dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (dx > 3 && dy > 3) add(out.overlap, `${label(kids[i])}  x  ${label(kids[j])} (${Math.round(dx)}x${Math.round(dy)})`);
      }
    }
  }
  // Content hidden behind the bottom bar at the end of the page.
  const bar = document.querySelector('.tabbar');
  const main = document.querySelector('main');
  if (bar && main && getComputedStyle(bar).display !== 'none') {
    const y0 = scrollY;
    scrollTo(0, document.documentElement.scrollHeight);
    const barTop = bar.getBoundingClientRect().top;
    if (barTop > innerHeight / 2) {
      const lowest = Math.max(0, ...[...main.querySelectorAll('*')].filter(e => shown(e) && !skip(e) && getComputedStyle(e).position !== 'fixed' && (e.children.length === 0 || [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))).map(e => e.getBoundingClientRect().bottom));
      out.behindBar = Math.max(0, Math.round(lowest - barTop + 4));
    }
    scrollTo(0, y0);
  }
  return out;
}
