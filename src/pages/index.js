import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import styles from './index.module.css';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { useEffect, useRef } from 'react';
import katex from 'katex';

// ─── KaTeX helper ────────────────────────────────────────────
function k(tex) {
  return katex.renderToString(tex, { displayMode: true, throwOnError: false });
}

// ─── GHOST POOL ──────────────────────────────────────────────
function buildPool(base) {
  return [
    { type: 'figure', src: `${base}img/Newton.webp`,          label: 'Newton' },
    { type: 'figure', src: `${base}img/Euler.webp`,           label: 'Euler' },
    { type: 'figure', src: `${base}img/Gauss.webp`,           label: 'Gauss' },
    { type: 'figure', src: `${base}img/Reimann.webp`,         label: 'Riemann' },
    { type: 'figure', src: `${base}img/Jacob_Bernoulli.webp`, label: 'Bernoulli' },
    { type: 'figure', src: `${base}img/Weierstrass.webp`,     label: 'Weierstrass' },
    { type: 'figure', src: `${base}img/Leibniz.webp`,         label: 'Leibniz' },
    { type: 'figure', src: `${base}img/Lagrange.webp`,        label: 'Lagrange' },

    { type: 'formula', html: k(String.raw`e^{i\pi} + 1 = 0`) },
    { type: 'formula', html: k(String.raw`\int_{-\infty}^{\infty} e^{-x^2}\ \mathrm{d}x = \sqrt{\pi}`) },
    { type: 'formula', html: k(String.raw`\zeta(s) = \sum_{n=1}^{\infty} \frac{1}{n^s}`) },
    { type: 'formula', html: k(String.raw`\nabla^2 \varphi = 0`) },
    { type: 'formula', html: k(String.raw`ds^2 = -c^2 dt^2 + dx^2`) },
    { type: 'formula', html: k(String.raw`f(x) = \frac{1}{\sigma\sqrt{2\pi}}e^{-\frac{1}{2}\left(\frac{x-\mu}{\sigma}\right)^2}`) },

    // Normal distribution bell curve
    { type: 'svg', width: 200, svg: `<svg width="200" height="90" viewBox="0 0 200 90" fill="none" xmlns="http://www.w3.org/2000/svg">
      <polyline
        points="0,88 10,88 20,87 30,85 40,80 50,70 60,54 70,35 80,18 90,9 100,6 110,9 120,18 130,35 140,54 150,70 160,80 170,85 180,87 190,88 200,88"
        stroke="rgba(255,255,255,0.75)" stroke-width="2" fill="none" stroke-linejoin="round"/>
      <line x1="0" y1="88" x2="200" y2="88" stroke="rgba(255,255,255,0.3)" stroke-width="1"/>
    </svg>` },

    // Unit circle
    { type: 'svg', width: 120, svg: `<svg width="120" height="120" viewBox="-1.4 -1.4 2.8 2.8" xmlns="http://www.w3.org/2000/svg">
      <circle cx="0" cy="0" r="1" stroke="rgba(255,255,255,0.55)" stroke-width="0.06" fill="none"/>
      <line x1="-1.3" y1="0" x2="1.3" y2="0" stroke="rgba(255,255,255,0.3)" stroke-width="0.04"/>
      <line x1="0" y1="-1.3" x2="0" y2="1.3" stroke="rgba(255,255,255,0.3)" stroke-width="0.04"/>
      <line x1="0" y1="0" x2="0.707" y2="-0.707" stroke="rgba(255,180,255,0.8)" stroke-width="0.06"/>
      <circle cx="0.707" cy="-0.707" r="0.08" fill="rgba(255,255,255,0.9)"/>
    </svg>` },
  ];
}

// ─── RANDOMNESS — tweak these freely ─────────────────────────
// Each pair is [smallest, largest]. A new value is picked every time.
const ON_SCREEN = [3, 6];         // how many at once
const STAY_MS   = [1000, 4500];   // how long each one stays fully visible
const GAP_MS    = [300, 1500];    // pause before the next one
const FADE_MS   = [1400, 2600];   // how long a fade in or out takes
const OPACITY   = [0.13, 0.31];   // how visible each one is
const SIZE      = [0.75, 1.25];   // 1 = the base sizes below

// ─── BASE SIZES ──────────────────────────────────────────────
const FORMULA_REM  = 2.3;
const FIGURE_PX    = 313;
const SVG_SCALE    = 1.9;
const PHONE_SCALE  = 0.6;         // everything is this much smaller on phones
const TITLE_MARGIN = 20;          // px kept clear around the title and button

const between    = ([min, max]) => min + Math.random() * (max - min);
const betweenInt = ([min, max]) => Math.floor(between([min, max + 1]));

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const overlaps = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function buildEl(item) {
  const el = document.createElement('div');
  el.className = styles.ghost;
  if (item.type === 'figure') {
    el.classList.add(styles.ghostFigure);
    const img = document.createElement('img');
    img.src = item.src;
    img.alt = item.label;
    img.style.width = '100%';
    img.style.display = 'block';
    el.appendChild(img);
  } else {
    el.classList.add(item.type === 'formula' ? styles.ghostFormula : styles.ghostSvg);
    el.innerHTML = item.html ?? item.svg;
  }
  return el;
}

function setSize(el, item, size) {
  if (item.type === 'figure') {
    el.style.width = `${FIGURE_PX * size}px`;
  } else if (item.type === 'formula') {
    el.style.fontSize = `${FORMULA_REM * size}rem`;
  } else {
    const svg = el.querySelector('svg');
    const { width, height } = svg.viewBox.baseVal;
    const w = item.width * SVG_SCALE * size;
    svg.setAttribute('width', w);
    svg.setAttribute('height', (w * height) / width);
  }
}

// The space taken by the title, tagline and button, so nothing covers them.
function titleBoxes(title, layer) {
  const origin = layer.getBoundingClientRect();
  return [...title.querySelectorAll('h1, p, a')].map((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = (node.tagName === 'A' ? node : range).getBoundingClientRect();
    return {
      x: r.left - origin.left - TITLE_MARGIN,
      y: r.top - origin.top - TITLE_MARGIN,
      w: r.width + 2 * TITLE_MARGIN,
      h: r.height + 2 * TITLE_MARGIN,
    };
  });
}

function useGhostLayer(layerRef, titleRef, baseUrl) {
  useEffect(() => {
    const layer = layerRef.current;
    const title = titleRef.current;
    if (!layer || !title) return undefined;

    const pool   = buildPool(baseUrl);
    const active = new Map();   // item on screen -> the box it takes up
    const timers = new Set();
    let deck = [];
    let stopped = false;

    function later(fn, ms) {
      const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    }

    // Like dealing cards: everything appears once, in random order, before
    // the deck is shuffled again. Skips anything still on screen.
    function draw() {
      if (!deck.length) deck = shuffle(pool);
      const i = deck.findIndex((item) => !active.has(item));
      return deck.splice(Math.max(i, 0), 1)[0];
    }

    // Any free point on the page. If it is too crowded, try a smaller size.
    function findSpot(el, item, size) {
      const W = layer.clientWidth;
      const H = layer.clientHeight;
      const taken = [...titleBoxes(title, layer), ...active.values()].filter(Boolean);
      for (const shrink of [1, 0.8, 0.6]) {
        setSize(el, item, size * shrink);
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (w > W || h > H) continue;
        for (let i = 0; i < 60; i++) {
          const box = { x: Math.random() * (W - w), y: Math.random() * (H - h), w, h };
          if (!taken.some((other) => overlaps(box, other))) return box;
        }
      }
      return null;
    }

    async function spawn() {
      if (active.size >= betweenInt(ON_SCREEN)) return;
      const item = draw();
      const el = buildEl(item);
      active.set(item, null);
      layer.appendChild(el);

      // Wait for the picture or math fonts, so the real size is known.
      try {
        await (item.type === 'figure' ? el.firstChild.decode() : document.fonts.ready);
      } catch {
        el.remove();
        active.delete(item);
        return;
      }
      if (stopped) return;

      const size = between(SIZE) * (layer.clientWidth <= 768 ? PHONE_SCALE : 1);
      const box = findSpot(el, item, size);
      if (!box) {
        el.remove();
        active.delete(item);
        deck.push(item);   // no room now: it keeps its turn for later
        return;
      }
      active.set(item, box);

      const fade = between(FADE_MS);
      el.style.left = `${box.x}px`;
      el.style.top = `${box.y}px`;
      el.style.transform = 'scale(0.94)';
      el.style.transitionDuration = `${fade}ms, 5s`;
      el.getBoundingClientRect();   // apply the start state before fading in
      el.style.opacity = between(OPACITY).toFixed(2);
      el.style.transform = 'scale(1)';

      later(() => {
        el.style.opacity = '0';
        el.style.transform = 'scale(1.05)';
        later(() => {
          el.remove();
          active.delete(item);
        }, fade + 100);
      }, fade + between(STAY_MS));
    }

    function tick() {
      spawn();
      later(tick, between(GAP_MS));
    }
    tick();

    return () => {
      stopped = true;
      timers.forEach(clearTimeout);
      layer.replaceChildren();
    };
  }, [baseUrl]);
}

function HomepageHeader() {
  const { siteConfig } = useDocusaurusContext();
  const baseUrl  = useBaseUrl('/');
  const layerRef = useRef(null);
  const titleRef = useRef(null);
  useGhostLayer(layerRef, titleRef, baseUrl);

  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div ref={layerRef} className={styles.ghostLayer} />
      <div ref={titleRef} className="container">
        <Heading as="h1" className="hero__title">{siteConfig.title}</Heading>
        <p className="hero__subtitle">{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/docs/About">
            What is this?
          </Link>
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  const { siteConfig } = useDocusaurusContext();
  return (
    <Layout
      title={`Hello from ${siteConfig.title}`}
      description="Description will go into a meta tag in <head />">
      <HomepageHeader />
    </Layout>
  );
}