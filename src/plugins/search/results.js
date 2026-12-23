// Results the way the search plugin shows them
const TITLE = 0;
const HEADING = 1;
const DESCRIPTION = 2;
const TEXT = 4;

const readable = (text) => text.replace(/\u2062/g, '');

function toResult({id, page, section, label}, type, shown, about) {
  const title = readable(page.title);
  const marks = shown.marks.map(({start, end}) => [start, end - start]);
  return {
    type,
    document: {i: id, t: shown.text, s: about, u: page.url, h: section.hash, b: page.path},
    page: {t: title, b: page.path},
    metadata: {all: {t: {position: marks.length ? marks : [[0, 0]]}}}, // it needs at least one
    tokens: label.marks
      .map(({start, end}) => label.text.slice(start, end).toLowerCase())
      .filter((word) => word.length > 1)
      .sort((a, b) => b.length - a.length),
  };
}

// One line, and below it where that is: the heading, or the text if that fits better
export function forSearchBox(result) {
  const {section, label, labelIs, piece, fit} = result;
  const heading = readable(section.heading);
  if (fit < 0.5 && piece.marks.length) return toResult(result, TEXT, piece, heading);
  if (labelIs === 'title') return toResult(result, TITLE, label);
  return toResult(result, HEADING, label, labelIs === 'box' ? heading : undefined);
}

// The heading, where it is, and some of the text
export function forResultsPage(result) {
  const {label, labelIs, piece} = result;
  if (!piece.text) return toResult(result, labelIs === 'title' ? TITLE : HEADING, label);
  return toResult(result, labelIs === 'title' ? DESCRIPTION : TEXT, piece, label.text);
}
