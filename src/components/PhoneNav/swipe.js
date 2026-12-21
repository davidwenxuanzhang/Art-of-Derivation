// Moving things with a finger: who gets a sideways swipe, and how things follow
// the finger and settle once it lifts.
//
// A sideways swipe goes to the first of these that applies:
//   1. the phone itself, if it starts at the edge of the screen (its own Back)
//   2. an equation or table, if it starts on one or right next to one
//   3. the menu or the sections list, which register themselves with onSwipe()

const EDGE = 24; // px at each screen edge left to the phone's own Back swipe
const DECIDE = 10; // px a finger moves before we know what it is doing
const NEAR_X = 28; // px beside an equation, and
const NEAR_Y = 12; // px above or below it, that still count as being on it
const FAR = 0.4; // how much of the way something has to go to stay there, but
const CARRY = 150; // ms: a quick swipe counts as if it went on for this long
const SPRING = 0.02; // how firmly things settle, per ms
const FRAME = 1000 / 60;

// What scrolls sideways inside a box of its own when it is wide: equations, tables, and
// formulas in a sentence. BOXES has everything else as well, see useEdgeFade.js
export const WIDE = '.equation-box, .theme-doc-markdown table, .katex[data-wide]';
export const BOXES = `${WIDE}, [data-wide]`;

// Is there anything to see past this edge? Equations often end in some empty space, after
// an index or a \quad for example, and nobody needs to scroll there.
const EMPTY = '.nulldelimiter, .arraycolsep, .katex-mathml, [style*="transparent"]';
function reaches(parent, edge) {
  return [...parent.childNodes].some((part) => {
    if (part.nodeType === Node.TEXT_NODE) {
      if (!/[^\s\u200b]/.test(part.data)) return false;
      const letters = document.createRange();
      letters.selectNodeContents(part);
      return letters.getBoundingClientRect().right > edge;
    }
    if (part.nodeType !== Node.ELEMENT_NODE || part.matches(EMPTY)) return false;
    if (part.firstChild && !part.matches(`svg, td, th, ${BOXES}`)) return reaches(part, edge);
    // KaTeX draws root signs and the like far too long, and then cuts them off
    const seen = part.matches('.katex svg') ? parent : part;
    const {width, height, right} = seen.getBoundingClientRect();
    return width > 0 && height > 0 && right > edge;
  });
}

// Does a box carry on out of sight, on the left or on the right?
export const moreLeft = (box) => box.scrollLeft > 1;
export const moreRight = (box) =>
  box.scrollWidth - box.clientWidth - box.scrollLeft >= 1 &&
  reaches(box, box.getBoundingClientRect().right + 1);

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Let go after moving something this far, at this speed: does it go all the way,
// or back to where it was?
export const goesOn = (moved, speed, width) => moved + speed * CARRY > width * FAR;

// Something that slides sideways. draw(x) returns how it looks when it is x px
// along, as a list of [element, styles], and range() how far it can go.
//
// It's all done with animations. Writing to an element's style instead would make
// the browser check every element inside it again, and long notes have thousands.
export function motion(draw, range) {
  let where = () => 0;
  let playing = []; // one animation for each element
  let held = false; // by a finger

  function play(steps, duration) {
    const before = playing;
    playing = steps[0].map(([element], i) =>
      element.animate(
        steps.map((step) => step[i][1]),
        {duration, fill: 'both'},
      ),
    );
    before.forEach((animation) => animation.cancel());
  }

  return {
    // Where it is now, even in the middle of a glide
    get x() {
      return where();
    },

    // Follow the finger: an animation of the whole way, wound to the right moment
    to(x) {
      const [start, end] = range();
      if (!held) {
        play([draw(start), draw(end)], 1000);
        playing.forEach((animation) => animation.pause());
        held = true;
      }
      for (const animation of playing) {
        animation.currentTime = ((x - start) / (end - start)) * 1000;
      }
      where = () => x;
    },

    // Let go: carry on at the finger's speed (px per ms), then settle like a spring
    glide(target, speed, done) {
      const gap = where() - target;
      const fastest = SPRING * Math.abs(gap); // any faster and it would shoot past
      const begin = gap > 0 ? Math.max(speed, -fastest) : Math.min(speed, fastest);
      const path = (time) =>
        target + (gap + (begin + SPRING * gap) * time) * Math.exp(-SPRING * time);

      const stops = [path(0)];
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (let time = FRAME; Math.abs(path(time) - target) > 0.5; time += FRAME) {
          stops.push(path(time));
        }
      }
      stops.push(target);
      play(stops.map(draw), (stops.length - 1) * FRAME);
      held = false;

      const [first] = playing;
      where = () => path(first.currentTime ?? 0);
      first.onfinish = () => {
        where = () => target;
        done?.();
      };
    },

    // Leave no trace
    clear() {
      playing.forEach((animation) => animation.cancel());
      playing = [];
      held = false;
      where = () => 0;
    },
  };
}

// Pull something that has nowhere to go, and it gives a little and springs back,
// the way the end of a list does on a phone. For an equation that fits on the
// screen it means: this is all of it.
const stretched = new WeakMap();
function stretch(box) {
  if (!stretched.has(box)) {
    const draw = (x) => [[box, {transform: `translate3d(${x}px, 0, 0)`}]];
    stretched.set(box, motion(draw, () => [-window.innerWidth, window.innerWidth]));
  }
  const pull = stretched.get(box);
  const from = pull.x;
  const give = (dx) => (dx * 0.55) / (1 + (Math.abs(dx) * 0.55) / window.innerWidth);
  return {
    move: (dx) => pull.to(from + give(dx)),
    end: () => pull.glide(0, 0, pull.clear),
  };
}

const canScroll = (box) => moreLeft(box) || moreRight(box);

// Is there anything around the finger that scrolls sideways by itself?
function scrollsSideways(element) {
  for (let el = element; el && el !== document.body; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowX) && canScroll(el)) return true;
  }
  return false;
}

// The equation or table at the finger. Fingers are wide and equations are thin,
// so just beside it counts too.
function wideBoxNear({target, x, y}) {
  if (!target.closest('main')) return undefined;
  return [...document.querySelectorAll(WIDE)].find((box) => {
    const area = (box.closest('.katex-display') ?? box).getBoundingClientRect();
    return (
      area.width > 0 &&
      x > area.left - NEAR_X &&
      x < area.right + NEAR_X &&
      y > area.top - NEAR_Y &&
      y < area.bottom + NEAR_Y
    );
  });
}

const takers = new Set();

// Who gets this swipe? null leaves it to the browser.
function whoTakes(swipe) {
  if (scrollsSideways(swipe.target)) return null;
  const box = wideBoxNear(swipe);
  if (box) return canScroll(box) ? null : stretch(box);
  for (const taker of takers) {
    const taken = taker(swipe);
    if (taken) return taken;
  }
  return null;
}

let swipe = null; // the finger on the screen, unless it's none of our business
let button = null; // the last one a swipe started on

function onStart(event) {
  if (swipe?.taken) onEnd(event); // a second finger landed
  button?.removeAttribute('data-swiped');
  const {clientX: x, clientY: y, target} = event.touches[0];
  const ignore =
    event.touches.length > 1 ||
    x < EDGE ||
    x > window.innerWidth - EDGE ||
    (window.visualViewport?.scale ?? 1) > 1.01 || // zoomed in: moving around
    target.closest('input, textarea, select');
  swipe = ignore ? null : {x, y, target, points: []};
}

function onMove(event) {
  if (!swipe) return;
  const {clientX: x, clientY: y} = event.touches[0];

  if (!swipe.taken) {
    const dx = x - swipe.x;
    const dy = y - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE) return;
    // Mostly up or down is scrolling
    const sideways = Math.abs(dx) > Math.abs(dy) * 1.5 && event.touches.length === 1;
    const selecting = !window.getSelection().isCollapsed;
    swipe.taken = sideways && !selecting ? whoTakes({...swipe, dx}) : null;
    if (!swipe.taken) {
      swipe = null;
      return;
    }
    swipe.x += Math.sign(dx) * DECIDE; // so that nothing jumps
    // Nobody is pressing the button under the finger, so it shouldn't look like it
    button = swipe.target.closest('a, button');
    button?.setAttribute('data-swiped', '');
  }

  if (event.cancelable) event.preventDefault(); // don't scroll the page too
  swipe.points = [...swipe.points.slice(-9), {x, time: event.timeStamp}];
  swipe.taken.move(x - swipe.x);
}

function onEnd(event) {
  const {taken, points} = swipe ?? {};
  swipe = null;
  if (!taken) return;
  const cancelled = event.type !== 'touchend';
  // The speed over the last tenth of a second, up to the moment the finger lifted.
  // So the longer it rested before that, the less it counts as a quick swipe.
  const recent = points.filter((point) => event.timeStamp - point.time < 100);
  const moved = recent.length ? recent[recent.length - 1].x - recent[0].x : 0;
  const speed = moved ? moved / (event.timeStamp - recent[0].time) : 0;
  taken.end(cancelled ? 0 : speed, cancelled);
}

// taker({target, dx}) returns {move(dx), end(speed, cancelled)} if it wants the
// swipe. Whoever registered first is asked first.
export function onSwipe(taker) {
  if (!takers.size) {
    document.addEventListener('touchstart', onStart, {passive: true});
    // Not passive: that's what lets it hold the page still during a swipe
    document.addEventListener('touchmove', onMove, {passive: false});
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
  }
  takers.add(taker);
  return () => {
    takers.delete(taker);
    if (takers.size) return;
    swipe = null;
    document.removeEventListener('touchstart', onStart);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
    document.removeEventListener('touchcancel', onEnd);
  };
}
