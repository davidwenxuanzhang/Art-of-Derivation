// Docusaurus builds the table of contents from the plain text of each heading,
// so "$\mathbb{Z}_m$" would show up as raw LaTeX. This re-renders those entries with KaTeX.
import katex from 'katex';

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const tags = { emphasis: 'em', strong: 'strong', delete: 'del' };

function toHtml(node) {
  if (node.type === 'inlineMath') return katex.renderToString(node.value, { throwOnError: false });
  if (node.type === 'text') return escapeHtml(node.value);
  if (node.type === 'inlineCode') return `<code>${escapeHtml(node.value)}</code>`;
  const inner = (node.children ?? []).map(toHtml).join('');
  const tag = tags[node.type];
  return tag ? `<${tag}>${inner}</${tag}>` : inner;
}

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach((c) => walk(c, visit));
    else if (child && typeof child === 'object') walk(child, visit);
  }
}

const hasMath = (node) =>
  node.type === 'inlineMath' || (node.children ?? []).some(hasMath);

export default function remarkTocMath() {
  return (root) => {
    const rendered = new Map();
    walk(root, (node) => {
      if (node.type === 'heading' && node.data?.id && hasMath(node)) {
        rendered.set(node.data.id, toHtml(node));
      }
    });
    if (rendered.size === 0) return;

    for (const node of root.children) {
      if (node.type !== 'mdxjsEsm') continue;
      const declaration = node.data?.estree?.body?.[0]?.declaration;
      if (declaration?.declarations?.[0]?.id?.name !== 'toc') continue;
      walk(declaration, (obj) => {
        if (obj.type !== 'ObjectExpression') return;
        const prop = (name) => obj.properties.find((p) => (p.key?.name ?? p.key?.value) === name);
        const html = rendered.get(prop('id')?.value?.value);
        const value = prop('value');
        if (html && value) value.value = { type: 'Literal', value: html };
      });
    }
  };
}
