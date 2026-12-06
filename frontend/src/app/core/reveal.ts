/**
 * Scroll reveal on every screen: cards, tiles and section titles that start below the visible part
 * of the page fade and rise in the first time they scroll into view. What's already on screen when
 * a page opens is left alone, so nothing blinks. Off with "reduce motion".
 */
const SELECTOR = '.page .card, .page .hub-tile, .page .section-title, .page article';

export const startScrollReveal = () => {
  if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const seen = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('rv-in');
      seen.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -6% 0px' });

  let queued = 0;
  const scan = () => {
    queued = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(SELECTOR))) {
      if (el.dataset['rv']) continue;
      el.dataset['rv'] = '1';
      // Pop-ups, and anything already visible, appear as they are.
      if (el.closest('.sheet') || el.getBoundingClientRect().top < window.innerHeight) continue;
      el.classList.add('rv');
      seen.observe(el);
    }
  };
  new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(scan); })
    .observe(document.body, { childList: true, subtree: true });
  scan();
};
