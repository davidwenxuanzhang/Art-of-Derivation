// Makes the site look right in browsers from before 2022, such as Safari on an iPhone
// that never got iOS 15.4. The oldest it works in is Safari 14.
//
// Most of Docusaurus's styles are in "cascade layers" (@layer), and a browser that doesn't
// know those skips all of them: only bare text is left. So the build makes a second copy
// of the finished stylesheet, translated into what older browsers understand, and only
// they load it. For every other browser nothing is different.
//
// Nothing here needs upkeep: styles added later are translated too. This is part of
// `npm run build`, so there is nothing to see of it with `npm run start`.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import cascadeLayers from '@csstools/postcss-cascade-layers';

const FOLDER = 'assets/css';
const FILE = 'old-browsers.css';
const IS_OLD = '!window.CSSLayerBlockRule'; // doesn't know layers

// The oldest ones don't know 'inset' either, nor two other things that came with it in
// Safari 14.1: 'translate', and a gap in a flexbox. That one can't be asked about.
const OLDEST = 'not (inset: 0)';

// What can't be translated one to one. Comes before the other styles.
const EXTRA = `
  /* The same as in KaTeX's stylesheet. That one comes from another server, so it isn't part
     of the translation, and Docusaurus would take away the space below an equation. */
  .katex-display {
    margin: 1em 0;
  }

  /* The portraits on the front page are blurred, and that leaves lines around them */
  [class*='ghostFigure'] {
    clip-path: inset(0);
  }

  @supports ${OLDEST} {
    /* A gap in the notes themselves, from a style={{…}}. How big it is can't be read
       from here. */
    [style*='gap:']:not([style*='grid']):not([style*='direction:']) > * + * {
      margin-left: 0.5rem;
    }

    /* The top bar, which slides away with 'translate', see PhoneNav/styles.module.css */
    @media (max-width: 996px) {
      html .navbar {
        transition: top 220ms cubic-bezier(0.32, 0.72, 0, 1);
      }

      html .navbar[data-away]:not(:focus-within) {
        top: calc(-2px - var(--ifm-navbar-height));
      }
    }
  }
`;

const {space} = postcss.list; // '0 1rem' -> ['0', '1rem']

function replace(declaration, others) {
  for (const [prop, value] of others) declaration.cloneBefore({prop, value});
  declaration.remove();
}

// inset: 0  ->  top: 0; right: 0; bottom: 0; left: 0
function translateInset(root) {
  root.walkDecls('inset', (declaration) => {
    const [top, right = top, bottom = top, left = right] = space(declaration.value);
    replace(declaration, Object.entries({top, right, bottom, left}));
  });
}

// margin-inline: auto  ->  margin-left: auto; margin-right: auto
function translateInlineAndBlock(root) {
  root.walkDecls(/^(margin|padding)-(inline|block)$/, (declaration) => {
    const [name, axis] = declaration.prop.split('-');
    const [first, last] = axis === 'inline' ? ['left', 'right'] : ['top', 'bottom'];
    const [start, end = start] = space(declaration.value);
    replace(declaration, [
      [`${name}-${first}`, start],
      [`${name}-${last}`, end],
    ]);
  });
}

// display: flex; gap: 1rem  ->  a margin between the things in there, for the oldest ones
function translateGap(root) {
  const flexes = new Set();
  root.walkDecls('display', ({value, parent: rule}) => {
    if (/flex/.test(value)) rule.selectors.forEach((selector) => flexes.add(selector));
  });

  const directions = new Map(); // can be another one on a small screen
  root.walkRules((rule) => {
    const styles = {};
    rule.each(({prop, value}) => {
      styles[prop] = value;
    });
    const [rowGap, columnGap = rowGap] = space(styles.gap ?? '');
    for (const selector of rule.selectors) {
      const before = directions.get(selector);
      const direction = styles['flex-direction'] ?? before ?? 'row';
      directions.set(selector, direction);

      const isColumn = direction.startsWith('column');
      const gap = isColumn ? styles['row-gap'] ?? rowGap : styles['column-gap'] ?? columnGap;
      if (!gap || !flexes.has(selector)) continue;
      const [side, other] = isColumn ? ['top', 'left'] : ['left', 'top'];
      const undo = before && before !== direction ? `margin-${other}: 0;` : '';
      rule.after(
        `@supports ${OLDEST} { ${selector} > * + * { margin-${side}: ${gap}; ${undo} } }`,
      );
    }
  });
}

// a:hover, a:focus-visible {…}  ->  a:hover {…} a:focus-visible {…}
// If a browser doesn't know one of them, it skips the other one as well.
function splitSelectors(root) {
  const isNew = (selector) => /:(focus-visible|is|where|has)\b/.test(selector);
  root.walkRules((rule) => {
    const known = rule.selectors.filter((selector) => !isNew(selector));
    if (!known.length || known.length === rule.selectors.length) return;
    rule.cloneBefore({selectors: known});
    rule.selectors = rule.selectors.filter(isNew);
  });
}

export default function oldBrowsers({baseUrl}) {
  return {
    name: 'old-browsers',

    // Written into the page while it loads, so that it's never seen without its styles
    injectHtmlTags() {
      const link = `<link rel="stylesheet" href="${baseUrl}${FOLDER}/${FILE}">`;
      return {
        headTags: [{tagName: 'script', innerHTML: `if(${IS_OLD})document.write('${link}')`}],
      };
    },

    async postBuild({outDir}) {
      const folder = path.join(outDir, FOLDER);
      const styles = fs
        .readdirSync(folder)
        .filter((file) => file.endsWith('.css') && file !== FILE)
        .map((file) => fs.readFileSync(path.join(folder, file), 'utf8'));
      const {root} = await postcss([cascadeLayers()]).process([EXTRA, ...styles].join('\n'), {
        from: undefined,
      });
      splitSelectors(root);
      translateInset(root);
      translateInlineAndBlock(root);
      translateGap(root);
      fs.writeFileSync(path.join(folder, FILE), root.toString());
    },
  };
}
