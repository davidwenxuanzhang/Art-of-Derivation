// The phone menu, on the left. It goes one level deeper with each tap and stays
// open until a page is picked. Swipe right inside it to go back a level. It
// replaces Docusaurus's own phone menu, see src/theme/Navbar/MobileSidebar.
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import clsx from 'clsx';
import {useHistory, useLocation} from '@docusaurus/router';
import {usePluginData} from '@docusaurus/useGlobalData';
import {useNavbarMobileSidebar} from '@docusaurus/theme-common/internal';
import Header from '@theme/Navbar/MobileSidebar/Header';
import Drawer, {afterNextFrame, centerCurrent} from './Drawer';
import {clamp, goesOn, motion, onSwipe} from './swipe';
import {LeftIcon, RightIcon} from './icons';
import styles from './styles.module.css';

const trimSlash = (url) => url.replace(/\/+$/, '');

// The levels that lead to a page, for example [Stony Brook, MAT 250].
function levelsTo(page, items, above = []) {
  for (const item of items) {
    const here = item.items && !item.isHeading ? [...above, item] : above;
    if (item.href && trimSlash(item.href) === page) return here;
    const found = item.items && levelsTo(page, item.items, here);
    if (found) return found;
  }
  return null;
}

// Docusaurus's own Link downloads every page listed on screen. On a phone plan
// that adds up, so this one starts loading a page when the finger lands on it.
function PageLink({href, isCurrent, onPick, ...props}) {
  const history = useHistory();
  return (
    <a
      {...props}
      href={href}
      aria-current={isCurrent ? 'page' : undefined}
      onTouchStart={() => window.docusaurus.preload(href)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        onPick();
        // Long notes take a phone a moment to draw. Let the menu start sliding
        // away first, so the tap is answered at once.
        if (!isCurrent) afterNextFrame(() => history.push(href));
      }}
    />
  );
}

function Row({item, page, inside, onOpen, onPick}) {
  const text = (
    <span className={styles.text}>
      <span className={styles.name}>
        {item.label}
        {item.note && <span className={styles.note}>{item.note}</span>}
      </span>
      {!item.items && item.topics?.length > 0 && (
        <span
          className={styles.topics}
          // Built from our own headings by src/plugins/navTree.js
          dangerouslySetInnerHTML={{
            __html: item.topics.map((topic) => `<span>${topic}</span>`).join(' '),
          }}
        />
      )}
    </span>
  );
  return (
    <li>
      {item.items ? (
        <button
          type="button"
          className={styles.row}
          aria-current={inside || undefined}
          onClick={() => onOpen(item)}>
          {text}
          <RightIcon size={18} />
        </button>
      ) : (
        <PageLink
          className={styles.row}
          href={item.href}
          isCurrent={trimSlash(item.href) === page}
          onPick={onPick}>
          {text}
        </PageLink>
      )}
    </li>
  );
}

// All subjects at once: the first level of the menu
function Subjects({row}) {
  const {items, links} = usePluginData('nav-tree');
  return (
    <>
      {items
        .filter((item) => item.isHeading)
        .map((item) => (
          <li key={item.label}>
            <p className={styles.heading}>{item.label}</p>
            <ul className={styles.tiles}>{item.items.map(row)}</ul>
          </li>
        ))}
      <li>
        <ul className={clsx(styles.tiles, styles.others)}>
          {items.filter((item) => !item.isHeading).map(row)}
          {links.map((link) => (
            <li key={link.href}>
              <a
                className={styles.row}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </li>
    </>
  );
}

// One level of the menu. Each lies on top of the one above it.
function Level({item, parent, isCurrent, onBack, row}) {
  const list = useRef(null);
  useLayoutEffect(() => centerCurrent(list.current), []);
  return (
    <div className={styles.level} inert={!isCurrent}>
      {item && (
        <div className={styles.head}>
          <button type="button" className={styles.back} onClick={onBack}>
            <LeftIcon size={18} />
            {parent?.label ?? 'All subjects'}
          </button>
          <p className={styles.title} tabIndex={-1}>
            {item.label}
          </p>
        </div>
      )}
      <ul ref={list} className={styles.list} tabIndex={-1}>
        {item ? (
          <>
            {item.href && !item.empty && row({...item, items: undefined})}
            {item.items.map(row)}
          </>
        ) : (
          <Subjects row={row} />
        )}
      </ul>
    </div>
  );
}

function Levels({stack, onPick}) {
  const {items} = usePluginData('nav-tree');
  const page = trimSlash(useLocation().pathname);
  const pageLevels = levelsTo(page, items) ?? [];
  const [levels, setLevels] = useState(pageLevels);
  const [leaving, setLeaving] = useState(null); // the level sliding out of view

  // x is how far the top level has been pushed aside. The one below it follows
  // at a quarter of the speed, which makes it look further away.
  const slideRef = useRef(null);
  slideRef.current ??= motion(
    (x) => {
      const [below, top] = [...stack.current.children].slice(-2);
      return [
        [top, {transform: `translate3d(${x}px, 0, 0)`}],
        [below, {transform: `translate3d(${(x - stack.current.clientWidth) / 4}px, 0, 0)`}],
      ];
    },
    () => [0, stack.current.clientWidth],
  );
  const slide = slideRef.current;

  // Keyboards and screen readers follow along.
  const focusTop = () => {
    const level = stack.current.children[latest.current.levels.length];
    level.querySelector('p[tabindex], ul').focus({preventScroll: true});
  };

  function goDeeper(item) {
    slide.clear();
    flushSync(() => {
      setLeaving(null);
      setLevels([...levels, item]);
    });
    slide.to(stack.current.clientWidth);
    slide.glide(0, 0, slide.clear);
    focusTop();
  }

  function goBack(speed = 0) {
    if (leaving) slide.clear(); // the one before is still on its way out
    flushSync(() => {
      setLeaving(levels[levels.length - 1]);
      setLevels(levels.slice(0, -1));
    });
    slide.glide(stack.current.clientWidth, speed, () => {
      flushSync(() => setLeaving(null));
      slide.clear();
    });
    focusTop();
  }

  const latest = useRef({});
  latest.current = {levels, leaving, goBack};

  // After arriving on a page, show the level that page is in.
  useLayoutEffect(() => {
    slide.clear();
    setLeaving(null);
    setLevels(levelsTo(page, items) ?? []);
  }, [page, items, slide]);

  // Swipe right to go back a level. A layout effect, so that it's asked before the
  // drawer around it.
  useLayoutEffect(
    () =>
      onSwipe(({target, dx}) => {
        if (dx < 0 || !stack.current.parentElement.contains(target)) return null;
        if (latest.current.leaving) {
          flushSync(() => setLeaving(null)); // still on its way out: done
          slide.clear();
        }
        if (!latest.current.levels.length) return null;
        const from = slide.x;
        const width = stack.current.clientWidth;
        return {
          move: (moved) => slide.to(clamp(from + moved, 0, width)),
          end: (speed, cancelled) => {
            if (!cancelled && goesOn(slide.x, speed, width)) latest.current.goBack(speed);
            else slide.glide(0, speed, slide.clear);
          },
        };
      }),
    [slide, stack],
  );

  const row = (item) => (
    <Row
      key={item.href ?? item.label}
      item={item}
      page={page}
      inside={pageLevels.includes(item)}
      onOpen={goDeeper}
      onPick={onPick}
    />
  );
  const shown = [null, ...levels, ...(leaving ? [leaving] : [])];
  return (
    <div ref={stack} className={styles.levels}>
      {shown.map((item, i) => (
        <Level
          key={shown.slice(1, i + 1).map(({label}) => label).join('/')}
          item={item}
          parent={shown[i - 1]}
          isCurrent={i === levels.length}
          onBack={() => goBack()}
          row={row}
        />
      ))}
    </div>
  );
}

// Slide the top bar away while reading down, and back when scrolling up.
function useRoomToRead(onPhone) {
  useEffect(() => {
    if (!onPhone) return undefined;
    const navbar = document.querySelector('.navbar');
    let last = window.scrollY;
    function onScroll() {
      const y = Math.max(0, window.scrollY);
      if (Math.abs(y - last) < 10) return;
      const atEnd = y + window.innerHeight > document.documentElement.scrollHeight - 10;
      const searching = navbar.contains(document.activeElement);
      if (y < last ? !atEnd : !searching) {
        navbar.toggleAttribute('data-away', y > last && y > navbar.offsetHeight);
      }
      last = y;
    }
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', onScroll);
      navbar.removeAttribute('data-away');
    };
  }, [onPhone]);
}

export default function Menu() {
  const {shouldRender: onPhone, shown, toggle} = useNavbarMobileSidebar();
  const stack = useRef(null);
  useRoomToRead(onPhone);
  if (!onPhone) return null;

  const setShown = (next) => {
    if (next !== shown) toggle();
  };
  return (
    <Drawer
      side="left"
      label="Menu"
      open={shown}
      onChange={setShown}
      onShow={() => centerCurrent(stack.current.lastElementChild.querySelector('ul'))}>
      <Header />
      <Levels stack={stack} onPick={() => setShown(false)} />
    </Drawer>
  );
}
