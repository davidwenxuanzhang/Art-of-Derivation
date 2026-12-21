// KaTeX builds an equation and its \tag (such as the square at the end of a proof)
// as one line. This puts the equation in a box of its own, next to the tag, so that
// on a phone it can scroll by itself while the tag stays where it is. The stylesheet
// does the rest, see "Phone and tablet layout" in src/css/custom.css.
//
// It works on whatever KaTeX makes, so any equation will do. On a desktop the box
// changes nothing.

const has = (node, name) => node?.properties?.className?.includes(name);

function find(node, name) {
  for (const child of node.children ?? []) {
    const found = has(child, name) ? child : find(child, name);
    if (found) return found;
  }
  return undefined;
}

const textOf = (node) =>
  node.type === 'text'
    ? node.value.replace(/\u200b/g, '') // KaTeX fills empty places with these
    : (node.children ?? []).map(textOf).join('');

// \begin{align} numbers its lines with CSS, so there is no text to read
const labelOf = (node) => (find(node, 'eqn-num') ? '(88)' : textOf(node));

// 'height:2.8em;vertical-align:-1em' -> 2.8
const em = (node, name) =>
  Number(node?.properties?.style?.match(new RegExp(`(?:^|;)${name}:(-?[\\d.]+)em`))?.[1] ?? 0);

// align and the like make one column of all their tags, as tall as the equation, with
// a place for every line. Returns the lines that have one, and how far down it is.
function linesOf(tag) {
  const [column] = tag.children;
  if (!has(column, 'vlist-t')) return [{label: textOf(tag), isLast: true}];
  const places = find(column, 'vlist');
  return (places?.children ?? [])
    .map((place, i, {length}) => ({
      label: labelOf(place),
      isLast: i === length - 1,
      down: em(places, 'height') + em(place, 'top') + em(place.children?.[0], 'height'),
    }))
    .filter(({label}) => label);
}

const span = (className, children) => ({
  type: 'element',
  tagName: 'span',
  properties: {className},
  children,
});

// Everything goes into one box, except for the tag. With \\ outside of align and the
// like, there is one for every line.
function inBoxes(parts) {
  const result = [];
  let equation;
  for (const part of parts) {
    if (has(part, 'tag') || has(part, 'newline')) {
      result.push(part);
      equation = undefined;
    } else if (equation) {
      equation.children.push(part);
    } else {
      equation = span([], [part]);
      result.push(span(['equation-box'], [equation]));
    }
  }
  return result;
}

function separate(display) {
  const line = find(display, 'katex-html');
  if (!line) return; // KaTeX couldn't read it and shows the error instead
  const kinds = display.properties.className;
  kinds.push('equation');

  line.children = inBoxes(line.children);
  const tag = line.children.find((child) => has(child, 'tag'));
  const box = line.children[line.children.indexOf(tag) - 1];
  if (!tag || !has(box, 'equation-box')) return;

  const lines = linesOf(tag);
  const label = lines.reduce((a, b) => (b.label.length > a.length ? b.label : a), '');
  if (lines.length !== 1 || !lines[0].isLast) {
    kinds.push('equation-by-line');
    if (label.length > 6) {
      // Too long to take that much of the screen all the time: let it scroll along
      line.children = [...box.children, tag];
      line.properties.className.push('equation-box');
    }
  } else if (label.length > 30) {
    kinds.push('equation-remark');
  } else {
    box.properties.dataTag = label;
    if (lines[0].down) {
      kinds.push('equation-column');
      tag.properties.style = `--above:${(lines[0].down - 0.9).toFixed(2)}em`;
    }
  }
}

export default function rehypeEquations() {
  return function walk(node) {
    if (has(node, 'katex-display')) separate(node);
    else node.children?.forEach(walk);
  };
}
