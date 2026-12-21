// Looks after everything that is too wide for where it is, so that nothing is cut off,
// and nothing sticks out.
//
// Equations and tables have a box they can scroll in. Anything else gets one as soon as
// it turns out to be too wide for the screen or for the colored box it's in, whatever it
// is: a long formula in a sentence, or something with a set width.
//
// The sides where a box carries on out of sight are marked, and the stylesheet fades
// them. Without that, a wide equation cut off at the edge looks like a finished one.
// For how all of this looks, see "Phone and tablet layout" in src/css/custom.css.
import {useEffect} from 'react';
import {BOXES, WIDE, moreLeft, moreRight} from './swipe';

// What things have to stay inside of, apart from the screen: a theorem, a derivation, or
// anything else with a border or a color. The inside of a derivation counts as well,
// because it's cut off for as long as the derivation opens.
const INSIDE = 'summary ~ *';
const STYLED = ':is([style*="border"], [style*="background"]):not(.katex *, svg *)';
const FRAMES = `.alert, ${STYLED}, ${INSIDE}`;

const leftOf = (element) => element.getBoundingClientRect().left;
const rightOf = (element) => element.getBoundingClientRect().right;

// How far to the right things in this element can go: up to the first border or color
// around them, or the edge of the screen. If something around them scrolls, any distance.
function edgeOf(element, text, screenEdge) {
  for (let box = element; box !== text; box = box.parentElement) {
    const {overflowX, borderRightWidth, backgroundColor} = getComputedStyle(box);
    if (overflowX !== 'visible' && !box.matches(INSIDE)) return Infinity;
    const isColored = backgroundColor !== 'rgba(0, 0, 0, 0)';
    if (isColored || parseFloat(borderRightWidth) > 0) return rightOf(box);
  }
  return screenEdge;
}

// The outermost things that go past an edge, except inside something that scrolls or
// cuts them off by itself
function pastEdge(parent, edge) {
  return [...parent.children].flatMap((child) => {
    if (child.matches('.equation-box')) return []; // reaches into the margin on purpose
    if (rightOf(child) > edge) return [child];
    // .base: a piece of a formula. Whatever is in there is inside it.
    const ends = child.matches('.base') || getComputedStyle(child).overflowX !== 'visible';
    return ends ? [] : pastEdge(child, edge);
  });
}

const isRow = (element) => /grid|flex/.test(getComputedStyle(element).display);

// Something centered hangs out on both sides when it's too wide, and nobody can scroll to
// the left one. With "safe" it starts on the left then.
const ALIGN = ['justifyContent', 'justifyItems', 'justifySelf', 'alignItems', 'alignSelf'];
function startOnTheLeft(text) {
  const rows = [...text.querySelectorAll(':not(.katex *, svg *)')].filter(isRow);
  for (const element of rows.flatMap((row) => [row, ...row.children])) {
    const style = getComputedStyle(element);
    for (const name of ALIGN) {
      if (/^(center|end|flex-end|right)$/.test(style[name])) {
        element.style[name] = `safe ${style[name]}`;
      }
    }
  }
}

// Lets something scroll: the thing itself, or the whole row if it's one of its columns.
// If that isn't enough to bring it back inside, then whatever it is in.
function makeBox(element, edge, frame) {
  let box = isRow(element.parentElement) ? element.parentElement : element;
  box.setAttribute('data-wide', '');
  while (rightOf(box) > edge && box !== frame && box.parentElement !== frame) {
    box.removeAttribute('data-wide');
    box = box.parentElement;
    box.setAttribute('data-wide', '');
  }
  return box;
}

// A label can hang over the start of an equation (\mathclap), where nobody can scroll to.
// This makes room for it, if there isn't enough already.
function makeRoom(box) {
  if (!box.matches('.equation-box')) return;
  const labels = [...box.querySelectorAll('.clap > .inner > *, .llap > .inner > *')];
  if (!labels.length) return;
  box.style.removeProperty('--room');
  const hidden = leftOf(box) - box.scrollLeft - Math.min(...labels.map(leftOf));
  if (hidden < 1) return;
  const free = Math.max(0, box.clientWidth - box.firstElementChild.offsetWidth);
  box.style.setProperty('--room', `${hidden + Math.min(hidden, free / 2)}px`);
}

export default function useEdgeFade(page) {
  useEffect(() => {
    const text = page && document.querySelector('.theme-doc-markdown');
    if (!text) return undefined;

    startOnTheLeft(text);

    function mark(boxes) {
      // Read everything first and only then write, which is much faster.
      const more = boxes.map((box) => [moreLeft(box), moreRight(box)]);
      boxes.forEach((box, i) => {
        box.toggleAttribute('data-more-left', more[i][0]);
        box.toggleAttribute('data-more-right', more[i][1]);
      });
    }

    // Reports every box once at the start, and again when it changes size, for
    // example when the phone is turned or a hidden derivation is opened.
    // (In the next frame, because marking them can change their size as well.)
    const sizes = new ResizeObserver((changes) => {
      const boxes = changes.map(({target}) => target);
      requestAnimationFrame(() => {
        boxes.forEach(makeRoom);
        mark(boxes);
      });
    });
    text.querySelectorAll(WIDE).forEach((box) => sizes.observe(box));

    // Whatever sticks out of a frame, or off the screen, gets a box to scroll in
    function keepInside(frame, screenEdge) {
      const over = frame.scrollWidth - frame.clientWidth;
      if (over < 1) return; // nearly always
      const edge = edgeOf(frame, text, screenEdge) + 1;
      if (over <= edge - rightOf(frame)) return; // it's still in the margin

      // Equations use a little of the margin next to them. Not if there isn't any.
      for (const box of frame.querySelectorAll('.equation-box')) {
        if (rightOf(box) > edge) box.setAttribute('data-tight', '');
      }
      // Two things next to each other that don't fit go below each other
      for (const {parentElement: row} of pastEdge(frame, edge)) {
        if (isRow(row) && row.children.length === 2) row.setAttribute('data-stacked', '');
      }
      for (const element of pastEdge(frame, edge)) {
        if (!element.closest('[data-wide]')) sizes.observe(makeBox(element, edge, frame));
      }
    }

    let measured = 0;
    function findWide() {
      const screen = document.documentElement.clientWidth;
      if (screen !== measured) {
        // Another width, so start again
        measured = screen;
        for (const box of text.querySelectorAll('[data-wide], [data-stacked], [data-tight]')) {
          ['data-wide', 'data-stacked', 'data-tight'].forEach((name) => box.removeAttribute(name));
          if (!box.matches(WIDE)) {
            sizes.unobserve(box);
            ['data-more-left', 'data-more-right'].forEach((name) => box.removeAttribute(name));
          }
        }
      }
      const screenEdge = rightOf(text) + (screen - text.clientWidth) / 2;
      const frames = [text, ...text.querySelectorAll(FRAMES)];
      frames.forEach((frame) => keepInside(frame, screenEdge));
    }

    // The text changes size with the screen, and when something in it arrives late. While
    // a derivation opens it never stops changing, so this waits until that is over.
    let next;
    const textSize = new ResizeObserver(() => {
      const isTurned = document.documentElement.clientWidth !== measured;
      clearTimeout(next);
      next = setTimeout(findWide, isTurned ? 0 : 100);
    });
    textSize.observe(text);

    // A derivation is about to open. By looking after it now, it opens to its full height.
    const opening = new MutationObserver(findWide);
    opening.observe(text, {attributes: true, attributeFilter: ['style'], subtree: true});

    // The math fonts can arrive later and change how wide everything is.
    function onFonts() {
      measured = 0;
      findWide();
      const boxes = [...text.querySelectorAll(BOXES)];
      boxes.forEach(makeRoom);
      mark(boxes);
    }
    document.fonts.addEventListener('loadingdone', onFonts);

    const onScroll = ({target}) => {
      if (target.matches?.(BOXES)) mark([target]);
    };
    document.addEventListener('scroll', onScroll, {capture: true, passive: true});
    return () => {
      clearTimeout(next);
      sizes.disconnect();
      textSize.disconnect();
      opening.disconnect();
      document.fonts.removeEventListener('loadingdone', onFonts);
      document.removeEventListener('scroll', onScroll, {capture: true});
    };
  }, [page]);
}
