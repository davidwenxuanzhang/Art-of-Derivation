// A panel that slides in from one side of the screen. The page slides along with
// it, so whatever you touched stays under your finger.
//   side="left"   swipe right to open it
//   side="right"  swipe left to open it
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import clsx from 'clsx';
import {useLockBodyScroll} from '@docusaurus/theme-common/internal';
import {clamp, goesOn, motion, onSwipe} from './swipe';
import styles from './styles.module.css';

// Everything on screen besides the drawers: the page itself and the bottom bar,
// which is only there on notes pages.
const pageParts = () =>
  [
    ...document.getElementById('__docusaurus').children,
    document.getElementById('page-bar'),
  ].filter(Boolean);

// Only one drawer can be open or moving at a time.
let busy = null;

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
  const rootRef = useRef(null);
  const scrimRef = useRef(null);
  const panelRef = useRef(null);
  const showRef = useRef(null);

  // The code below is set up once, so it reads the latest props from here.
  const latest = useRef({});
  latest.current = {onChange, onShow};

  useLayoutEffect(() => {
    const root = rootRef.current;
    const scrim = scrimRef.current;
    const panel = panelRef.current;
    const opens = side === 'left' ? 1 : -1; // the direction that opens this side
    let heading = false; // open or closed, once it stops moving
    let width = 0;
    let page = [];

    // x is how many px of the panel are on screen.
    const slide = motion(
      (x) => [
        [panel, {transform: `translate3d(${opens * (x - width)}px, 0, 0)`}],
        [scrim, {opacity: x / width}],
        ...page.map((part) => [part, {transform: `translate3d(${opens * x}px, 0, 0)`}]),
      ],
      () => [0, width],
    );

    function appear() {
      if (busy === side) return;
      busy = side;
      width = panel.offsetWidth;
      page = pageParts();
      root.dataset.shown = '';
      latest.current.onShow?.();
    }

    function disappear() {
      slide.clear();
      delete root.dataset.shown;
      if (busy === side) busy = null;
    }

    function settle(open, speed) {
      heading = open;
      slide.glide(open ? width : 0, speed, open ? undefined : disappear);
    }

    // Opened or closed with a tap. After a swipe it's already on its way.
    showRef.current = (next) => {
      if (next === heading) return;
      appear();
      settle(next, 0);
    };

    const stopSwipes = onSwipe(({dx}) => {
      // The other way is for the other drawer. But once this one is open, every
      // sideways swipe is meant for it.
      const opening = dx * opens > 0;
      if ((busy && busy !== side) || !(heading || opening)) return null;
      appear();
      const from = slide.x;
      return {
        move: (moved) => slide.to(clamp(from + opens * moved, 0, width)),
        end: (speed, cancelled) => {
          const was = heading;
          const pace = opens * speed; // above 0 is towards open
          const switches = was
            ? goesOn(width - slide.x, -pace, width)
            : goesOn(slide.x, pace, width);
          const next = switches && !cancelled ? !was : was;
          settle(next, pace);
          // React has work to do now. Let the glide start first.
          if (next !== was) afterNextFrame(() => latest.current.onChange(next));
        },
      };
    });

    // The panel gets another width when the phone is turned.
    const onResize = () => {
      if (!heading) return;
      width = panel.offsetWidth;
      slide.clear();
      slide.to(width);
    };
    window.addEventListener('resize', onResize);

    return () => {
      stopSwipes();
      window.removeEventListener('resize', onResize);
      disappear();
    };
  }, [side]);

  useLayoutEffect(() => showRef.current(open), [open, side]);

  // Keep the page behind from scrolling. On long notes this takes a moment.
  const [locked, setLocked] = useState(false);
  useEffect(() => afterNextFrame(() => setLocked(open)), [open]);
  useLockBodyScroll(locked);

  useEffect(() => {
    if (!open) return undefined;
    const panel = panelRef.current;
    const cameFrom = document.activeElement;
    panel.focus({preventScroll: true});
    const onKeyDown = (event) => {
      if (event.key === 'Escape') latest.current.onChange(false);
    };
    // The Tab key stays inside while it's open.
    const onFocusIn = (event) => {
      if (!panel.contains(event.target)) panel.focus({preventScroll: true});
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      if (cameFrom?.isConnected) cameFrom.focus({preventScroll: true});
    };
  }, [open]);

  return createPortal(
    <div ref={rootRef} className={clsx(styles.drawer, styles[side])}>
      <div ref={scrimRef} className={styles.scrim} onClick={() => onChange(false)} />
      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        inert={!open}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
