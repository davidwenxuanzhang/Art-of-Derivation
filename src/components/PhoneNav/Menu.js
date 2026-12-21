// The phone menu, on the left. It goes one level deeper with each tap and stays
// open until a page is picked. It replaces Docusaurus's own phone menu, see
// src/theme/Navbar/MobileSidebar.
import React, {useEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import {useHistory, useLocation} from '@docusaurus/router';
import {usePluginData} from '@docusaurus/useGlobalData';
import {useNavbarMobileSidebar} from '@docusaurus/theme-common/internal';
import Header from '@theme/Navbar/MobileSidebar/Header';
import Drawer, {afterNextFrame, centerCurrent} from './Drawer';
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
          dangerouslySetInnerHTML={{__html: item.topics.join(' · ')}}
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

function Levels({list, onPick}) {
  const {items, links} = usePluginData('nav-tree');
  const page = trimSlash(useLocation().pathname);
  const pageLevels = levelsTo(page, items) ?? [];
  const [levels, setLevels] = useState(pageLevels);
  const [moved, setMoved] = useState(null);
  const title = useRef(null);

  // After arriving on a page, show the level that page is in.
  useEffect(() => {
    setLevels(levelsTo(page, items) ?? []);
    setMoved(null);
  }, [page, items]);

  // After going a level deeper or back, start at the current page if it's there.
  useEffect(() => {
    if (!moved) return;
    centerCurrent(list.current);
    (title.current ?? list.current).focus({preventScroll: true});
  }, [levels, moved, list]);

  const level = levels[levels.length - 1];
  const goTo = (next, direction) => {
    setLevels(next);
    setMoved(direction);
  };
  const row = (item) => (
    <Row
      key={item.href ?? item.label}
      item={item}
      page={page}
      inside={pageLevels.includes(item)}
      onOpen={(opened) => goTo([...levels, opened], 'fromRight')}
      onPick={onPick}
    />
  );

  return (
    <>
      {level && (
        <div className={styles.head}>
          <button
            type="button"
            className={styles.back}
            onClick={() => goTo(levels.slice(0, -1), 'fromLeft')}>
            <LeftIcon size={18} />
            {levels[levels.length - 2]?.label ?? 'All subjects'}
          </button>
          <p ref={title} className={styles.title} tabIndex={-1}>
            {level.label}
          </p>
        </div>
      )}
      <ul
        ref={list}
        key={levels.map((item) => item.label).join('/')}
        className={clsx(styles.list, moved && styles[moved])}
        tabIndex={-1}>
        {level ? (
          <>
            {level.href && !level.empty && row({...level, items: undefined})}
            {level.items.map(row)}
          </>
        ) : (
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
        )}
      </ul>
    </>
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
  const list = useRef(null);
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
      onShow={() => centerCurrent(list.current)}>
      <Header />
      <Levels list={list} onPick={() => setShown(false)} />
    </Drawer>
  );
}
