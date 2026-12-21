// The bar at the bottom of every notes page on a phone, plus the list of this
// page's sections that slides in from the right.
import React, {useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useIsBrowser from '@docusaurus/useIsBrowser';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import {useThemeConfig, useWindowSize} from '@docusaurus/theme-common';
import {useHistoryPopHandler, useNavbarMobileSidebar} from '@docusaurus/theme-common/internal';
import IconClose from '@theme/Icon/Close';
import Drawer, {centerCurrent} from './Drawer';
import {LeftIcon, MenuIcon, RightIcon, SectionsIcon} from './icons';
import useEdgeFade from './useEdgeFade';
import styles from './styles.module.css';

// The bar is kept outside the page, because it has to stay at the bottom of the
// screen while the page slides sideways. One place for it, shared by all pages.
let dock = null;
function getDock() {
  if (!dock) {
    dock = document.createElement('div');
    dock.id = 'page-bar'; // slides along with the page, see Drawer.js
    dock.className = styles.dock;
    document.body.append(dock);
  }
  return dock;
}

// The previous or next page, named so it's clear where the arrow leads.
function Step({to, name, children}) {
  return to ? (
    <Link className={styles.button} to={to.permalink} aria-label={`${name}: ${to.title}`}>
      {children}
      <span>{to.title}</span>
    </Link>
  ) : (
    <span className={clsx(styles.button, styles.off)}>{children}</span>
  );
}

// The phone's Back button closes the list first, as it does in an app.
function CloseOnBack({onClose}) {
  useHistoryPopHandler(() => {
    onClose();
    return false;
  });
  return null;
}

// The last heading that has reached the top of the screen.
function sectionInView(sections) {
  const reached = sections.filter(
    ({id}) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 100,
  );
  return reached[reached.length - 1];
}

function Sections({title, sections, onPhone}) {
  const [open, setOpen] = useState(false);
  const list = useRef(null);
  const close = () => setOpen(false);

  function markCurrent() {
    const links = [...list.current.querySelectorAll('a, button')];
    const current = sections.indexOf(sectionInView(sections)) + 1; // 0 is the page title
    links.forEach((link, i) => {
      if (i === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    centerCurrent(list.current);
  }

  return (
    <>
      <button
        type="button"
        className={clsx(styles.button, !sections.length && styles.off)}
        disabled={!sections.length}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}>
        <SectionsIcon />
        <span>Sections</span>
      </button>
      {onPhone && sections.length > 0 && (
        <Drawer side="right" label="Sections" open={open} onChange={setOpen} onShow={markCurrent}>
          {open && <CloseOnBack onClose={close} />}
          <div className={clsx(styles.head, styles.headWithClose)}>
            <p className={styles.title}>Sections</p>
            <button type="button" className={styles.close} aria-label="Close" onClick={close}>
              <IconClose color="var(--ifm-color-emphasis-600)" />
            </button>
          </div>
          <ul ref={list} className={clsx(styles.list, styles.sections)}>
            <li>
              <button
                type="button"
                className={styles.row}
                onClick={() => {
                  close();
                  window.scrollTo(0, 0);
                }}>
                {title}
              </button>
            </li>
            {sections.map(({id, level, value}) => (
              <li key={id} className={clsx(level > 2 && styles.sub)}>
                <a
                  className={styles.row}
                  href={`#${id}`}
                  onClick={close}
                  // The same HTML Docusaurus uses for the list on desktop
                  dangerouslySetInnerHTML={{__html: `<span>${value}</span>`}}
                />
              </li>
            ))}
          </ul>
        </Drawer>
      )}
    </>
  );
}

export default function PageBar() {
  const {metadata, frontMatter, toc} = useDoc();
  const {tableOfContents} = useThemeConfig();
  const menu = useNavbarMobileSidebar();
  const isBrowser = useIsBrowser();
  const onPhone = useWindowSize() === 'mobile';
  useEdgeFade(onPhone && metadata.id);

  const min = frontMatter.toc_min_heading_level ?? tableOfContents.minHeadingLevel;
  const max = frontMatter.toc_max_heading_level ?? tableOfContents.maxHeadingLevel;
  const sections = frontMatter.hide_table_of_contents
    ? []
    : toc.filter(({level}) => level >= min && level <= max);

  const bar = (
    <nav className={styles.bar} aria-label="This page">
      <button
        type="button"
        className={styles.button}
        aria-haspopup="dialog"
        aria-expanded={menu.shown}
        onClick={menu.toggle}>
        <MenuIcon />
        <span>Menu</span>
      </button>
      <Step to={metadata.previous} name="Previous">
        <LeftIcon />
      </Step>
      <Step to={metadata.next} name="Next">
        <RightIcon />
      </Step>
      <Sections
        key={metadata.id}
        title={metadata.title}
        sections={sections}
        onPhone={onPhone}
      />
    </nav>
  );
  return isBrowser ? createPortal(bar, getDock()) : bar;
}
