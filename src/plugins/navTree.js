// Prepares the data behind the phone menu (src/components/PhoneNav).
//
// Nothing here needs upkeep. The structure comes from the navbar in
// docusaurus.config.js and from the sidebars, and the topics under each lecture
// come from that lecture's own headings. Add a page and it appears in the menu.
import fs from 'fs';
import path from 'path';
import katex from 'katex';

// Everyday words, which don't say what a heading is about. A heading made of nothing
// else, such as "Last Time", "Recap of Last Week" or "Practice Question 2", is left out
// of the menu, and the smaller headings (###) below it are shown instead. One word about
// the subject is enough to stay: "Proof" is left out, "Direct Proof" isn't.
//
// To choose yourself what the menu says about a lecture, add a line like this at the
// top of its file, below the title:   topics: Vectors, Dot Product
const EVERYDAY_WORDS = new Set(
  `
  lecture class classes course recitation session chapter section part unit topic
  semester week day time today yesterday tomorrow last previous previously next
  earlier later before after now again first second third final new old

  overview outline summary introduction intro preview goal plan agenda aim objective
  motivation background content announcement reminder review recap recall revisit
  continue continued continuing continuation start begin beginning end conclusion
  takeaway warm wrap up follow left off leftover rest bonus extra misc miscellaneous

  practice exercise problem question q answer solution example application homework hw
  definition terminology terminologies notation property properties proof lemma
  theorem corollary remark note comment idea fact case step detail

  a an the this that these those it its i we us our you your my some any all few more
  of in on at to for from with without by about behind into and or but as so if then
  is are was were be been do does did done have has had can could will would should
  let what where when why how which who want need know learn see look go cover covered
  discuss discussed talk understand remember main basic key important useful
  thing other additional quick short brief side
  `
    .trim()
    .split(/\s+/),
);

// 'The [*direct*](url) proof' -> 'The direct proof'
const withoutMarkdown = (text) =>
  text
    .replace(/\{\/\*.*?\*\/\}|<[^>]+>/g, '') // comments and tags
    .replace(/!?\[(.*?)\]\(.*?\)/g, '$1') // links and pictures
    .replace(/\\([^\w\s])|[*`]|~~|(?<!\w)_|_(?!\w)/g, '$1'); // bold and so on, but not \*

const saysNothing = (heading) =>
  (withoutMarkdown(heading).toLowerCase().match(/\p{L}+(?:['’]\p{L}+)?/gu) ?? [])
    .map((word) => word.replace(/['’]s$/, ''))
    .every((word) => EVERYDAY_WORDS.has(word) || EVERYDAY_WORDS.has(word.replace(/s$/, '')));

const trimSlash = (url) => url.replace(/\/+$/, '');

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 'Arithmetic Modulo $m$' -> HTML with the math typeset
function headingToHtml(heading) {
  return heading
    .split(/((?<!\\)\$[^$]+\$)/)
    .map((part) =>
      /^\$.+\$$/.test(part)
        ? katex.renderToString(part.slice(1, -1), {throwOnError: false, output: 'html'})
        : escapeHtml(withoutMarkdown(part)),
    )
    .join('')
    .trim();
}

// The big headings (##) that say something, and the smaller ones below those that don't
function headingsOf(text) {
  const headings = [];
  let inCode = false;
  let lookBelow = true;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const [, level, heading] = (!inCode && line.match(/^(##|###)\s+(.*?)(?:\s*\{#.*\})?\s*$/)) || [];
    if (level === '##') lookBelow = saysNothing(heading);
    if (heading && !saysNothing(heading) && (level === '##' || lookBelow)) headings.push(heading);
  }
  return headings;
}

function topicsOf(doc, text) {
  const {topics} = doc.frontMatter;
  // Separated by commas, except for those inside math: 'Graph of $f(x,y)$, Limits'
  const chosen = topics && String(topics).match(/(?:\$[^$]*\$|[^,])+/g);
  return (chosen || headingsOf(text)).map(headingToHtml).filter(Boolean);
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
          topics: note ? undefined : topicsOf(doc, text),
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
          topics: /\p{L}/u.test(label) ? undefined : topicsOf(doc, read(doc)),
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
