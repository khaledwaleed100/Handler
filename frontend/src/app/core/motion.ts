/** Small helpers for the app's animations. All of them stand down for "reduce motion". */
export const stillPlease = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** True the first time this phone asks about `key`, so a moment plays once. */
export const firstTime = (key: string) => {
  if (stillPlease()) return false;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, '1');
    return true;
  } catch {
    return false; // storage blocked: better never than every time
  }
};

/** A football kicked in an arc from one element to another, e.g. from "I'm in" into the spots counter. */
export const kickBall = (from: DOMRect, to: { x: number; y: number }) => {
  if (stillPlease()) return;
  const ball = document.createElement('span');
  ball.textContent = '⚽';
  ball.className = 'kick-ball';
  ball.setAttribute('aria-hidden', 'true');
  ball.style.cssText = 'position:fixed;left:0;top:0;z-index:80;font-size:1.6rem;line-height:1;pointer-events:none;';
  document.body.appendChild(ball);
  const start = { x: from.left + from.width / 2, y: from.top };
  const peak = { x: (start.x + to.x) / 2, y: Math.min(start.y, to.y) - 110 };
  const at = (p: { x: number; y: number }, turn: number, size: number) => `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${size})`;
  const flight = ball.animate(
    [{ transform: at(start, 0, 1) }, { transform: at(peak, 320, 1.5), offset: 0.5 }, { transform: at(to, 720, .8) }],
    { duration: 750, easing: 'cubic-bezier(.3,.1,.5,1)' }
  );
  flight.onfinish = flight.oncancel = () => ball.remove();
};
