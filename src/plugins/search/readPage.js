// Takes a finished page apart for the search: its sections, the titles of its boxes, and
// the text, with the equations as plain text ('x² + y² = r²').
import {createRequire} from 'module';

const require = createRequire(import.meta.url);
const cheerio = createRequire(require.resolve('@easyops-cn/docusaurus-search-local'))('cheerio');

// Invisible, keeps the letters of an equation apart: 'dx' is d times x, and not a word
const TIMES = '\u2062';

const SMALL = {
  '^': [
    '0123456789+−=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUW',
    '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁᵂ',
  ],
  _: ['0123456789+−=()aehijklmnoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ'],
};
const ACCENTS = {'ˉ': '\u0304', '^': '\u0302', '~': '\u0303', '⃗': '\u20d7', '˙': '\u0307', '¨': '\u0308'};
const DOUBLE_STRUCK = {R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ', H: 'ℍ'};
const WIDE_OPERATORS = /^[=≠<>≤≥≈≡∼≅∈∉⊂⊆→←↔⇒⇔⟹⟺⟶↦∣∧∨]$/;

const TINY = new RegExp(`[${SMALL['^'][1]}${SMALL._[1]}\u2061\u2062\\p{M}]`, 'gu');

// 'x₁²', '12', 'f(x)' or '√(a+b)', where it's clear without brackets what belongs together
const isOneThing = (text) =>
  /^(.?|\d+|√?\p{L}?\([^()]*\))$/u.test(text.replace(TINY, '').trim());
const inBrackets = (text) => (isOneThing(text) ? text : `(${text})`);

// ('^', 'n−1') -> 'ⁿ⁻¹', or '^(2x)' if there are no small letters for it
function small(sign, text) {
  if (!text) return '';
  if (/^′+$/.test(text)) return text;
  const [normal, tiny] = SMALL[sign];
  const letters = [...text.replace(/[\s\u2061\u2062]/g, '')];
  return letters.every((letter) => normal.includes(letter))
    ? TIMES + letters.map((letter) => [...tiny][normal.indexOf(letter)]).join('')
    : sign + inBrackets(text);
}

// One equation as text. KaTeX puts every equation into the page as MathML too, for screen
// readers, and that says what is a fraction, a root and so on, whatever it was typed with.
function mathToText(node) {
  if (node.type === 'text') return node.data;
  const {name, attribs = {}} = node;
  const items = (node.children ?? []).filter((child) => child.type === 'tag');
  const [a = '', b = '', c = ''] = /^m(frac|root|su|under|over)/.test(name)
    ? items.map(mathToText)
    : [];

  switch (name) {
    case 'annotation':
    case 'mphantom':
      return '';
    case 'mi':
    case 'mn':
    case 'mo':
    case 'mtext': {
      const text = node.children.map(mathToText).join('');
      if (name === 'mi' && attribs.mathvariant === 'double-struck') return DOUBLE_STRUCK[text] ?? text;
      if (name === 'mtext') return text.replace(/\u00a0/g, ' ');
      return WIDE_OPERATORS.test(text) ? ` ${text} ` : text;
    }
    case 'mspace':
      return ' ';
    case 'mfrac':
      return attribs.linethickness === '0px'
        ? `${a} choose ${b}`
        : `${inBrackets(a)}/${inBrackets(b)}`;
    case 'msqrt':
      return `√${inBrackets(rowToText(items))}`;
    case 'mroot':
      return `${small('^', b)}√${inBrackets(a)}`;
    case 'msup':
      return a + small('^', b);
    case 'msub':
      return a + small('_', b);
    case 'msubsup':
    case 'munderover':
      return a + small('_', b) + small('^', c);
    case 'munder':
    case 'mover': {
      if (/^[⏞⏟]$/.test(b.trim())) return a;
      if (ACCENTS[b.trim()]) return isOneThing(a) ? a + ACCENTS[b.trim()] : a;
      const isWord = items[1]?.name === 'mtext' || /[⏞⏟]/.test(items[0]?.children?.[1]?.children?.[0]?.data);
      return isWord ? `${a} (${b}) ` : a + small(name === 'munder' ? '_' : '^', b);
    }
    case 'mtr':
      return `${items.map(mathToText).filter((cell) => cell.trim()).join(' ')}\n`;
    default:
      return rowToText(items);
  }
}

// Letters next to each other are a product, except for upright ones: 'V', 'a', 'r'
function rowToText(items) {
  let row = '';
  let last;
  for (const item of items) {
    const text = mathToText(item);
    if (!text) continue;
    const upright = item.name === 'mi' && item.attribs.mathvariant === 'normal';
    const touches = /[\p{L}\p{N}]$/u.test(row) && /^[\p{L}\p{N}]/u.test(text);
    const isName = (part) => /\p{L}{2}$/u.test(part) || /^\p{L}{2}/u.test(part);
    if (touches && !(upright && last)) {
      row += item.name === 'mtext' || isName(row) || isName(text) ? ' ' : TIMES;
    }
    row += text;
    last = upright;
  }
  // 'sin' is followed by an invisible sign
  return row.replace(/\u2061\s*(?=[\p{L}\p{N}√])/gu, ' ').replace(/\u2061/g, '');
}

const BLOCKS =
  /^(p|div|li|ul|ol|table|tr|td|th|br|hr|summary|details|blockquote|pre|figure|figcaption|section|h[1-6])$/;
const SKIP = 'script, style, svg, button, iframe, nav, footer, .hash-link, a.card';

const tidy = (text) =>
  text
    .replace(/[\u200b\u200c\u200d\ufeff\u00ad]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[\s]*/g, '\n')
    .trim();

export default function readPage(html) {
  const $ = cheerio.load(html);
  if (/noindex/.test($('meta[name="robots"]').attr('content'))) return null;
  const article = $('article').first();

  const names = (selector) => $(selector).toArray().map((item) => tidy($(item).text()));
  const path = [
    ...names('.navbar .dropdown__link--active, .navbar .navbar__link--active').slice(0, 1),
    ...names('.breadcrumbs__item').slice(1, -1),
  ];

  const textOf = (node) => {
    if (node.type === 'text') return node.data;
    if (node.type !== 'tag') return '';
    if ($(node).hasClass('katex')) {
      const math = $(node).find('math')[0];
      return math ? mathToText(math) : '';
    }
    if (node.name === 'img') return ` ${node.attribs.alt ?? ''} `;
    const text = node.children.map(textOf).join('');
    return BLOCKS.test(node.name) ? `\n${text}\n` : text;
  };

  const oneLine = (node) => tidy(textOf(node)).replace(/\n/g, ' ');
  const body = article.find('.theme-doc-markdown').first();
  const hasMore = body.find('a.card, img, iframe, video, canvas').length > 0;
  body.find(SKIP).remove();
  const title = body.find('h1').length ? oneLine(body.find('h1')[0]) : '';
  if (!title) return null;

  const sections = [{heading: title, hash: '', boxes: [], text: ''}];
  const now = () => sections[sections.length - 1];

  (function read(node) {
    const isTag = node.type === 'tag';
    if (isTag && /^h[1-6]$/.test(node.name)) {
      const heading = oneLine(node);
      if (node.name === 'h1' || !heading) return;
      if (node.attribs.id) {
        sections.push({heading, hash: `#${node.attribs.id}`, boxes: [], text: ''});
      } else {
        now().boxes.push(heading);
      }
    } else if (isTag && /admonitionHeading/.test(node.attribs.class)) {
      const name = oneLine(node);
      if (name) now().boxes.push(name);
    } else if (!isTag || node.name === 'img' || $(node).hasClass('katex')) {
      now().text += textOf(node);
    } else {
      const gap = BLOCKS.test(node.name) ? '\n' : '';
      now().text += gap;
      node.children.forEach(read);
      now().text += gap;
    }
  })(body[0]);

  sections.forEach((section) => {
    section.text = tidy(section.text);
  });

  const isEmpty = !hasMore && sections.every(({text}) => !text); // only a title so far
  return {title, path, sections, ...(isEmpty && {isEmpty})};
}
