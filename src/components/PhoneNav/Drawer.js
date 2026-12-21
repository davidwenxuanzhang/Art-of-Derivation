// A panel that slides in from one side of the screen and follows the finger.
//   side="left"   swipe right to open it
//   side="right"  swipe left to open it
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import clsx from 'clsx';
import {useLockBodyScroll} from '@docusaurus/theme-common/internal';
import styles from './styles.module.css';

const EDGE = 24;        // px at each screen edge left to the phone's own Back swipe
const DECIDE = 8;       // px a finger moves before we know what it is doing
const FLICK = 0.35;     // px per ms: a quick flick is enough, without a long drag
const COMMIT = 0.4;     // otherwise, how far across it has to be dragged
const SETTLE = [140, 320]; // ms to glide into place, shorter after a fast swipe

// Only one drawer can be open or moving at a time.
let busy = null;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Wide equations and tables keep their own sideways scrolling.
function scrollsSideways(element) {
  for (let el = element; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const {overflowX} = getComputedStyle(el);
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
  }
  return false;
}

// Do something slow once the screen has been redrawn, so that an animation
// that was just started isn't held up by it.
export function afterNextFrame(callback) {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(callback);
  });
  return () => cancelAnimationFrame(frame);
}

// Bring the highlighted row to the middle of a scrolling list.
export function centerCurrent(list) {
  const row = list?.querySelector('[aria-current]');
  if (row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
}

export default function Drawer({side, label, open, onChange, onShow, children}) {
  const root = useRef(null);
  const scrim = useRef(null);
  const panel = useRef(null);
  const shownByFinger = useRef(false);

  // The listeners below are attached once, so they read the latest props here.
  const latest = useRef({});
  latest.current = {open, onChange, onShow};

  // Keep the page behind from scrolling. On long notes this takes a moment.
  const [locked, setLocked] = useState(false);
  useEffect(() => afterNextFrame(() => setLocked(open)), [open]);
  useLockBodyScroll(locked);

  // From here the stylesheet decides the position, not the finger.
  useLayoutEffect(() => {
    panel.current.style.transform = '';
    scrim.current.style.opacity = '';
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    busy = side;
    if (!shownByFinger.current) latest.current.onShow?.();
    shownByFinger.current = false;

    const cameFrom = document.activeElement;
    panel.current.focus({preventScroll: true});
    const onKeyDown = (event) => {
      if (event.key === 'Escape') latest.current.onChange(false);
    };
    // The Tab key stays inside while it's open.
    const onFocusIn = (event) => {
      if (!panel.current.contains(event.target)) panel.current.focus({preventScroll: true});
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      busy = null;
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      if (cameFrom?.isConnected) cameFrom.focus({preventScroll: true});
    };
  }, [open, side]);

  useEffect(() => {
    const opens = side === 'left' ? 1 : -1; // the direction that opens this side
    let drag = null;

    function onStart(event) {
      if (drag?.active) onEnd({type: 'touchcancel'}); // a second finger landed
      drag = null;
      const {open} = latest.current;
      const {clientX: x, clientY: y, target} = event.touches[0];
      const ignore =
        event.touches.length > 1 ||
        (busy && !open) ||
        x < EDGE ||
        x > window.innerWidth - EDGE ||
        (window.visualViewport?.scale ?? 1) > 1.01 || // zoomed in: moving around
        !window.getSelection().isCollapsed || // selecting text
        target.closest('input, textarea, select') ||
        scrollsSideways(target);
      if (!ignore) drag = {x, y, active: false};
    }

    function onMove(event) {
      if (!drag) return;
      const {clientX: x, clientY: y} = event.touches[0];

      if (!drag.active) {
        const dx = x - drag.x;
        const dy = y - drag.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE) return;
        const {open, onShow} = latest.current;
        const opening = dx * opens > 0;
        // Mostly up or down is scrolling. The other way is for the other drawer,
        // but once this one is open, every sideways swipe is meant for it.
        if (Math.abs(dx) < Math.abs(dy) * 1.5 || !(open || opening) || event.touches.length > 1) {
          drag = null;
          return;
        }
        // Start from where it is on screen, so it can be caught while moving.
        const width = panel.current.offsetWidth;
        const {m41: shift} = new DOMMatrix(getComputedStyle(panel.current).transform);
        const from = 1 - Math.abs(shift) / width;
        drag = {active: true, x: drag.x + Math.sign(dx) * DECIDE, from, width, points: []};
        busy = side;
        if (!open) {
          shownByFinger.current = true;
          onShow?.();
        }
        root.current.dataset.dragging = '';
      }

      if (event.cancelable) event.preventDefault(); // don't scroll the page too
      drag.shown = clamp(drag.from + (opens * (x - drag.x)) / drag.width, 0, 1);
      drag.points = [...drag.points.slice(-4), {x, time: event.timeStamp}];
      panel.current.style.transform = `translate3d(${(drag.shown - 1) * opens * 100}%, 0, 0)`;
      scrim.current.style.opacity = drag.shown;
    }

    function onEnd(event) {
      if (!drag?.active) {
        drag = null;
        return;
      }
      const {shown, width, points} = drag;
      drag = null;
      const {open} = latest.current;

      let next = open;
      let speed = 0;
      if (event.type !== 'touchcancel') {
        const first = points[0];
        const last = points[points.length - 1];
        const rested = event.timeStamp - last.time > 80; // stopped before letting go
        if (!rested && last.time > first.time) {
          speed = (opens * (last.x - first.x)) / (last.time - first.time);
        }
        if (Math.abs(speed) > FLICK) next = speed > 0;
        else next = open ? shown > 1 - COMMIT : shown > COMMIT;
      }

      const left = Math.abs((next ? 1 : 0) - shown) * width;
      const time = clamp(left / Math.max(Math.abs(speed), 1), ...SETTLE);
      root.current.style.setProperty('--settle', `${Math.round(time)}ms`);
      delete root.current.dataset.dragging;

      if (next === open) {
        busy = open ? side : null;
        shownByFinger.current = false;
        panel.current.style.transform = '';
        scrim.current.style.opacity = '';
      } else {
        // Glide from here the moment the finger lifts, then tell React.
        panel.current.style.transform = next ? 'none' : `translate3d(${-opens * 100}%, 0, 0)`;
        scrim.current.style.opacity = next ? 1 : 0;
        afterNextFrame(() => latest.current.onChange(next));
      }
    }

    // passive: false lets onMove stop the page from scrolling during a swipe
    document.addEventListener('touchstart', onStart, {passive: true});
    document.addEventListener('touchmove', onMove, {passive: false});
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      if (busy === side) busy = null;
    };
  }, [side]);

  return createPortal(
    <div ref={root} className={clsx(styles.drawer, styles[side], open && styles.open)}>
      <div ref={scrim} className={styles.scrim} onClick={() => onChange(false)} />
      <div
        ref={panel}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        inert={!open}
        onTransitionEnd={(event) => {
          if (event.target === panel.current) root.current.style.removeProperty('--settle');
        }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
