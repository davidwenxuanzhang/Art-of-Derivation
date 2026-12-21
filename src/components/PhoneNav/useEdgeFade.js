// Marks the sides where an equation or table carries on off screen, so that the
// stylesheet can fade them (see "Phone and tablet layout" in src/css/custom.css).
// Without that, a wide equation cut off at the edge looks like a finished one.
import {useEffect} from 'react';
import {WIDE} from './swipe';

export default function useEdgeFade(page) {
  useEffect(() => {
    if (!page) return undefined;

    // Read everything first and only then write, which is much faster.
    function mark(boxes) {
      const hidden = boxes.map((box) => {
        const left = box.scrollLeft;
        return [left, box.scrollWidth - box.clientWidth - left];
      });
      boxes.forEach((box, i) => {
        box.toggleAttribute('data-more-left', hidden[i][0] > 1);
        box.toggleAttribute('data-more-right', hidden[i][1] > 1);
      });
    }

    const boxes = [...document.querySelectorAll(WIDE)];
    // Reports every box once at the start, and again when it changes size, for
    // example when the phone is turned or a hidden derivation is opened.
    const sizes = new ResizeObserver((changes) => mark(changes.map(({target}) => target)));
    boxes.forEach((box) => sizes.observe(box));
    // The math fonts can arrive later and change how wide everything is.
    let here = true;
    document.fonts.ready.then(() => here && mark(boxes));

    const onScroll = ({target}) => {
      if (target.matches?.(WIDE)) mark([target]);
    };
    document.addEventListener('scroll', onScroll, {capture: true, passive: true});
    return () => {
      here = false;
      sizes.disconnect();
      document.removeEventListener('scroll', onScroll, {capture: true});
    };
  }, [page]);
}
