// Prepares the data behind the phone menu (src/components/PhoneNav).
//
// Nothing here needs upkeep. The structure comes from the navbar in
// docusaurus.config.js and from the sidebars, and the topics under each lecture
// come from that lecture's own headings. Add a page and it appears in the menu.
import fs from 'fs';
import path from 'path';
import katex from 'katex';

// Big headings (##) to leave out of the menu, in lower case. Many lectures have
// these, so they don't help anyone find one. The smaller headings (###) below them
// are shown instead. After adding one here, restart `npm run start`.
const SHARED_HEADINGS = [
  'overview',
  'lecture overview',
  'lecture',
  'continue lecture',
  'recitation',
  'review',
  'recap',
];

const trimSlash = (url) => url.replace(/\/+$/, '');

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 'Arithmetic Modulo $m$ {#modulo}' -> HTML with the math typeset
function headingToHtml(heading) {
  return heading
    .replace(/\s*\{#[^}]*\}\s*$/, '')
    .split(/(\$[^$]+\$)/)
    .map((part) =>
      /^\$.+\$$/.test(part)
        ? katex.renderToString(part.slice(1, -1), {throwOnError: false, output: 'html'})
        : escapeHtml(part.replace(/<[^>]+>/g, '').replace(/[*_`]/g, '')),
    )
    .join('')
    .trim();
}

function topicsOf(text) {
  const topics = [];
  let inCode = false;
  let shared = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const heading = !inCode && line.match(/^(##|###)\s+(.+)$/);
    if (!heading) continue;
    const topic = headingToHtml(heading[2]);
    if (heading[1] === '##') {
      shared = SHARED_HEADINGS.includes(topic.toLowerCase());
      if (!shared) topics.push(topic);
    } else if (shared) {
      topics.push(topic);
    }
  }
  return topics;
}

// '9/24/2026 - Lecture 4' says more than its label '9/24/2026': keep 'Lecture 4'
function noteFrom(title, label) {
  if (!title.startsWith(label)) return undefined;
  return title.slice(label.length).match(/^\s*[-–—:]\s*(.+)$/)?.[1];
}

export default function navTree({siteDir, siteConfig}) {
  return {
    name: 'nav-tree',

    async allContentLoaded({allContent, actions}) {
      const {docs, sidebars} =
        allContent['docusaurus-plugin-content-docs'].default.loadedVersions[0];
      const docById = new Map(docs.map((doc) => [doc.id, doc]));
      const docByPath = new Map(docs.map((doc) => [trimSlash(doc.permalink), doc]));

      const read = (doc) =>
        fs
          .readFileSync(path.join(siteDir, doc.source.replace(/^@site\//, '')), 'utf8')
          .replace(/^---[\s\S]*?\n---/, '');

      // A group of pages, with the page of its own that some groups have
      function toGroup(label, doc, items) {
        if (!doc) return {label, items};
        const text = read(doc);
        const note = noteFrom(doc.title, label);
        return {
          label,
          note,
          href: doc.permalink,
          empty: !text.trim() || undefined, // only a title so far: nothing to open
          topics: note ? undefined : topicsOf(text),
          items,
        };
      }

      // One sidebar entry -> {label, note, href, topics, items}
      function toItem(entry) {
        if (entry.type === 'category') {
          const doc = entry.link?.type === 'doc' ? docById.get(entry.link.id) : undefined;
          return toGroup(entry.label, doc, entry.items.map(toItem).filter(Boolean));
        }
        if (entry.type === 'link') return {label: entry.label, href: entry.href};
        const doc = docById.get(entry.id);
        if (!doc || doc.unlisted) return null;
        const label = String(doc.frontMatter.sidebar_label ?? entry.label ?? doc.title).trim();
        return {
          label,
          note: noteFrom(doc.title, label),
          href: doc.permalink,
          // Names explain themselves. Dates don't, so list what they cover.
          topics: /\p{L}/u.test(label) ? undefined : topicsOf(read(doc)),
        };
      }

      // One navbar link -> the whole sidebar behind it
      function toSection({label, to}) {
        const href = trimSlash(siteConfig.baseUrl) + to;
        const doc = docByPath.get(trimSlash(href));
        const items = (sidebars[doc?.sidebar] ?? [])
          .filter((entry) => entry.id !== doc.id)
          .map(toItem)
          .filter(Boolean);
        return items.length ? toGroup(label, doc, items) : {label, href: doc?.permalink ?? href};
      }

      const navbar = siteConfig.themeConfig.navbar.items;
      actions.setGlobalData({
        items: navbar
          .filter((item) => item.to || item.items)
          .map((item) =>
            item.items
              ? {label: item.label, isHeading: true, items: item.items.map(toSection)}
              : toSection(item),
          ),
        links: navbar
          .filter((item) => item.href)
          .map((item) => ({label: item.label ?? item['aria-label'], href: item.href})),
      });
    },
  };
}
