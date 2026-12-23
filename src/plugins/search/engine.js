// The search itself. Every section of the notes gets points for how well it fits what
// somebody typed, and the best ones are shown:
//
// - Rare words count more than common ones, so in "Bayes theorem" it's "Bayes" that matters.
// - A word in a heading, or in the title of a box, counts more than one in the text.
// - The page and the course a section belongs to count as well: "MAT307 Lagrange".
// - Words don't have to be exact. Typos, other endings ("derivatives"), unfinished words,
//   missing spaces ("crossproduct") and initials ("IVT") are fine, they just count less.
//
// Nothing here knows what the notes are about, so nothing has to be added for new ones.
import {separate, sameWay} from './equations';
import {fold, singular, stem, wordsOf} from './words';

// How much a word counts, depending on where it is
const IN_HEADING = 1;
const IN_BOX_TITLE = 0.9;
const IN_TEXT = 0.45; // up to a third more if it's there several times
const IN_PAGE_TITLE = 0.6;
const IN_PATH = 0.55; // the course, for example
const ELSEWHERE_ON_PAGE = 0.15;
const EMPTY_PAGE = 0.7; // nothing but a title so far

const SMALL_WORDS = new Set(
  `a an the of in on at to by for from with and or is are was be do does did can what how why
   when where which who it its this that i we my me about find show`.split(/\s+/),
);

const MONTHS =
  'january february march april may june july august september october november december'.split(' ');

// '10/28/2026 - Lecture 27' can be found with 'October 28' too
const withMonth = (title) =>
  title.replace(/\b(\d\d?)\/(\d\d?)\/(\d{4})\b/, (date, month, day, year) =>
    MONTHS[month - 1] ? `${date} ${MONTHS[month - 1]} ${day} ${year}` : date,
  );

// How many letters have to be changed, added, left out or swapped to get from one word to
// the other, or to the beginning of the other
function distance(typed, word) {
  let before;
  let row = Array.from({length: word.length + 1}, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) {
        next[j] = Math.min(next[j], before[j - 2] + 1);
      }
    }
    [before, row] = [row, next];
  }
  return {toWord: row[word.length], toBeginning: Math.min(...row)};
}

// [a, b, c] -> [a, b], [a, b, c], [b, c]. Not more than six at a time
function piecesOf(list) {
  const pieces = [];
  for (let from = 0; from < list.length; from++) {
    for (let to = from + 2; to <= Math.min(list.length, from + 6); to++) {
      pieces.push(list.slice(from, to));
    }
  }
  return pieces;
}

const typosAllowed = (length) => (length < 4 ? 0 : length < 6 ? 1 : length < 9 ? 2 : 3);

export function createSearch(pages) {
  // ── Getting ready: which word is where ──────────────────────────────────
  const words = [];
  const byWord = new Map();
  const wordFor = (word) => {
    let entry = byWord.get(word);
    if (!entry) {
      entry = {
        id: words.length,
        word,
        singular: singular(word),
        stem: stem(word),
        labels: new Map(), // section -> how much it counts there
        texts: new Map(), // section -> how often
        titles: new Set(), // pages
        paths: new Set(), // pages
      };
      words.push(entry);
      byWord.set(word, entry);
    }
    return entry;
  };
  const idsOf = (text) => wordsOf(text).map(({word}) => wordFor(word).id);

  const joined = new Map(); // 'crossproduct' -> ['cross', 'product']
  const initials = new Map(); // 'ivt' -> {whole, part}: sections with such a heading
  const sections = [];

  pages.forEach((page, p) => {
    idsOf(withMonth(page.title)).forEach((id) => words[id].titles.add(p));
    const folders = decodeURI(page.url).split('/').slice(3, -1);
    idsOf([...page.path, ...folders, page.about ?? ''].join(' ')).forEach((id) =>
      words[id].paths.add(p),
    );

    page.sections.forEach((section, i) => {
      const s = sections.length;
      const names = [i ? section.heading : withMonth(section.heading), ...section.boxes];
      const labels = names.map(idsOf);
      labels.forEach((ids, n) => {
        ids.forEach((id) => {
          const {labels: places} = words[id];
          places.set(s, Math.max(places.get(s) ?? 0, n ? IN_BOX_TITLE : IN_HEADING));
        });
        const letters = ids.map((id) => words[id].word).filter((word) => !/\d/.test(word));
        for (const piece of piecesOf(letters)) {
          const edges = [piece[0], piece[piece.length - 1]];
          if (!edges.some((word) => SMALL_WORDS.has(word))) joined.set(piece.join(''), piece);
        }
        for (const list of [letters, letters.filter((word) => !SMALL_WORDS.has(word))]) {
          for (const piece of piecesOf(list)) {
            const isWhole = piece.length === list.length;
            if (!isWhole && piece.length < 3) continue;
            const key = piece.map((word) => word[0]).join('');
            if (!initials.has(key)) initials.set(key, {whole: new Set(), part: new Set()});
            initials.get(key)[isWhole ? 'whole' : 'part'].add(s);
          }
        }
      });
      const text = idsOf(section.text);
      text.forEach((id) => words[id].texts.set(s, (words[id].texts.get(s) ?? 0) + 1));
      sections.push({...section, page: p, index: i, labels, textIds: text});
    });
  });
  const sectionsOf = pages.map(() => []);
  sections.forEach(({page}, s) => sectionsOf[page].push(s));

  // ── What a typed word can stand for: word -> how sure, from 0 to 1 ──────
  const remembered = new Map();
  const howOften = (entry) => (entry ? entry.labels.size + entry.texts.size : 0);

  function meaningsOf(typed, unfinished) {
    const key = typed + (unfinished ? '…' : '');
    if (remembered.has(key)) return remembered.get(key);
    const meanings = new Map();
    const add = (id, sure) => sure > (meanings.get(id) ?? 0) && meanings.set(id, sure);

    if (SMALL_WORDS.has(typed) && !unfinished) {
      if (byWord.has(typed)) add(byWord.get(typed).id, 1);
    } else if (/^\d+$/.test(typed)) {
      words.forEach(({id, word}) => {
        if (word === typed) add(id, 1);
        else if (unfinished && /^\d/.test(word) && word.startsWith(typed)) add(id, 0.5);
      });
    } else {
      const exists = byWord.has(typed);
      const base = singular(typed);
      const root = stem(typed);
      const typos = [];
      words.forEach(({id, word, singular: one, stem: other}) => {
        if (word === typed) return add(id, 1);
        if (one === base) return add(id, 0.97);
        if (other === root) add(id, exists ? 0.4 : 0.65);
        if (typed.length > 1 && word.startsWith(typed)) {
          const share = typed.length / word.length;
          if (unfinished) return add(id, 0.7 + 0.25 * share);
          return add(id, exists || typed.length < 3 ? 0.3 : 0.4 + 0.4 * share);
        }
        if (typed.length > 3 && word.length > typed.length && word.includes(typed)) add(id, 0.35);

        const allowed = typosAllowed(typed.length);
        if (!allowed || word.length < 3 || word.length < typed.length - allowed) return undefined;
        if (!unfinished && word.length > typed.length + allowed) return undefined;
        const {toWord, toBeginning} = distance(typed, word);
        const mistakes = unfinished ? Math.min(toWord, toBeginning + 0.5) : toWord;
        if (mistakes > allowed) return undefined;
        // The first letter is rarely wrong
        return typos.push({id, mistakes: mistakes + (word[0] === typed[0] ? 0 : 0.75)});
      });
      const exact = exists || [...meanings.values()].some((sure) => sure > 0.7);
      const fewest = Math.min(...typos.map(({mistakes}) => mistakes));
      const often = howOften(byWord.get(typed));
      for (const {id, mistakes} of typos) {
        if (!exact) {
          // Only the closest ones. 'bays' is more likely to be 'Bayes', which is in a
          // heading, than 'says'
          if (mistakes > fewest + 1) continue;
          const isTopic = words[id].labels.size || words[id].paths.size;
          add(id, (0.85 - 0.15 * mistakes) * (isTopic ? 1 : 0.7));
        } else if (mistakes <= 1 && typed.length > 5) {
          // There are typos in the notes as well: if one of the two is much more common,
          // it's the same word
          const other = howOften(words[id]);
          const isSame = Math.max(often, other) >= 5 * Math.min(often, other);
          add(id, exists && isSame ? 0.85 : 0.3);
        }
      }
    }
    remembered.set(key, meanings);
    return meanings;
  }

  // 'crossproduct' -> ['cross', 'product'], unless there is such a word
  function takeApart(typed, unfinished) {
    if (typed.length < 5 || /\d/.test(typed) || byWord.has(typed)) return [typed];
    const sure = Math.max(0, ...meaningsOf(typed, unfinished).values());
    if (sure > 0.9) return [typed];
    let best;
    let fewest = (typed.length < 7 ? 0.5 : 2) + 0.1; // mistakes, if it's long enough for any
    joined.forEach((parts, whole) => {
      if (Math.abs(whole.length - typed.length) > 2 && !(unfinished && whole.length > typed.length)) return;
      const {toWord, toBeginning} = distance(typed, whole);
      const mistakes = unfinished ? Math.min(toWord, toBeginning + 0.5) : toWord;
      if (mistakes < fewest) [best, fewest] = [parts, mistakes];
    });
    // One word with as few mistakes is the better guess
    return best && 0.85 - 0.15 * fewest > sure ? best : [typed];
  }

  // ── Searching ───────────────────────────────────────────────────────────
  const total = sections.length;
  const rarity = (count) => Math.log(1 + (total - count + 0.5) / (count + 0.5));

  function termsFor(typed) {
    const {words: text, equations} = separate(typed);
    const unfinished = !equations.length && /[\p{L}\p{N}]$/u.test(typed) && !/[α-ω]$/i.test(typed);
    const list = wordsOf(text).map(({word}) => word);
    const parts = list.flatMap((word, i) => takeApart(word, unfinished && i === list.length - 1));

    const terms = parts.map((word, i) => {
      const last = unfinished && i === parts.length - 1;
      const term = {word, meanings: new Map(meaningsOf(word, last)), sections: new Map()};
      const {whole = [], part = []} = (word.length > 2 && initials.get(word)) || {};
      whole.forEach((s) => term.sections.set(s, 0.8));
      if (!byWord.has(word)) part.forEach((s) => term.sections.set(s, 0.7));
      return term;
    });
    // 'eigen value' -> 'eigenvalue'
    terms.slice(1).forEach((term, i) => {
      const whole = byWord.get(terms[i].word + term.word);
      if (!whole || /\d/.test(whole.word)) return;
      terms[i].meanings.set(whole.id, 0.95);
      term.meanings.set(whole.id, 0.95);
    });

    for (const equation of equations) {
      const found = new Map();
      // 'a²+b²=c²' is 'c²=a²+b²' as well
      const otherWay = equation.split('=').reverse().join('=');
      sections.forEach((section, s) => {
        section.equations ??= sameWay(`${section.heading}\n${section.text}`).text;
        const at = Math.max(section.equations.indexOf(equation), section.equations.indexOf(otherWay));
        if (at < 0) return;
        const inside = /[a-z0-9]/.test(equation[0]) && /[a-z0-9^]/.test(section.equations[at - 1] ?? '');
        found.set(s, (inside ? 0.7 : 0.9) + 0.1 / (1 + section.equations.length / 200));
      });
      if (found.size) {
        terms.push({equation, otherWay, meanings: new Map(), sections: found});
      } else {
        // Not there like this, but maybe the letters and numbers in it are
        wordsOf(equation).forEach(({word}) =>
          terms.push({word, meanings: new Map(meaningsOf(word, false)), sections: new Map()}),
        );
      }
    }

    for (const term of terms) {
      const best = Math.max(0, ...term.meanings.values());
      const places = new Set(term.sections.keys());
      term.meanings.forEach((sure, id) => {
        if (sure < best - 0.1) return;
        words[id].labels.forEach((_, s) => places.add(s));
        words[id].texts.forEach((_, s) => places.add(s));
        [words[id].titles, words[id].paths].forEach((pagesWithIt) =>
          pagesWithIt.forEach((p) => sectionsOf[p].forEach((s) => places.add(s))),
        );
      });
      term.weight = rarity(places.size) * (SMALL_WORDS.has(term.word) ? 0.15 : 1);
    }
    return terms;
  }

  // How much of what was typed stands next to each other here, in the same order
  function inOrder(terms, ids) {
    let all = 0;
    let found = 0;
    for (let t = 1; t < terms.length; t++) {
      const [first, second] = [terms[t - 1], terms[t]];
      const weight = first.weight + second.weight;
      all += weight;
      if (ids.some((id, i) => i && first.meanings.has(ids[i - 1]) && second.meanings.has(id))) {
        found += weight;
      }
    }
    return all ? found / all : 0;
  }

  // A heading or the title of a box: how much of what was typed is in it, and the other
  // way round. 'Variance' fits 'variance' better than 'Variance of Random Sample' does.
  function fitOf(terms, ids) {
    let typed = 0;
    const used = new Set();
    for (const {meanings, weight} of terms) {
      let best = 0;
      ids.forEach((id, i) => {
        const sure = meanings.get(id) ?? 0;
        if (sure) used.add(i);
        best = Math.max(best, sure);
      });
      typed += best * weight;
    }
    const importance = (id) => rarity(words[id].labels.size) + 0.1;
    const all = ids.reduce((sum, id) => sum + importance(id), 0);
    const covered = ids.reduce((sum, id, i) => sum + (used.has(i) ? importance(id) : 0), 0);
    const wanted = terms.reduce((sum, {weight}) => sum + weight, 0);
    return {typed: typed / wanted, covered: all ? covered / all : 0};
  }

  function rank(terms) {
    const wanted = terms.reduce((sum, {weight}) => sum + weight, 0);
    const points = new Float64Array(total);
    const found = new Float64Array(total);
    const own = new Uint8Array(total); // fits by itself, and not only because of its page
    const matters = new Uint8Array(total);
    const isMinor = ({word, equation}) => !equation && (word.length < 3 || SMALL_WORDS.has(word));
    const anyMajor = !terms.every(isMinor);

    for (const term of terms) {
      const {meanings, sections: places, weight} = term;
      const here = new Map(places); // section -> points for this word
      const onPage = new Map();
      const best = Math.max(0, ...meanings.values(), ...places.values());
      const isIn = new Map(); // section -> how sure it is that the word is there at all
      const keep = (map, key, value) => value > (map.get(key) ?? 0) && map.set(key, value);
      places.forEach((sure, s) => keep(isIn, s, sure / best));
      meanings.forEach((sure, id) => {
        const {labels, texts, titles, paths} = words[id];
        [labels, texts].forEach((map) => map.forEach((_, s) => keep(isIn, s, sure / best)));
        [titles, paths].forEach((set) =>
          set.forEach((p) => sectionsOf[p].forEach((s) => keep(isIn, s, sure / best))),
        );
        labels.forEach((value, s) => keep(here, s, sure * value));
        titles.forEach((p) => keep(onPage, p, sure * IN_PAGE_TITLE));
        paths.forEach((p) => keep(onPage, p, sure * IN_PATH));
        // A single letter is in some equation of almost every section
        if (term.word?.length === 1) return;
        texts.forEach((count, s) =>
          keep(here, s, sure * IN_TEXT * (1 + Math.min(count - 1, 4) / 12)),
        );
      });
      here.forEach((value, s) => {
        if (value > (onPage.get(sections[s].page) ?? 0)) own[s] = 1;
      });
      here.forEach((value, s) => {
        keep(onPage, sections[s].page, value * ELSEWHERE_ON_PAGE);
      });
      sections.forEach(({page}, s) => {
        const value = Math.max(here.get(s) ?? 0, onPage.get(page) ?? 0);
        points[s] += value * weight;
        if (value) found[s] += weight * (isIn.get(s) ?? 0.5);
        if (value && !(anyMajor && isMinor(term))) matters[s] = 1;
      });
    }

    const results = [];
    sections.forEach((section, s) => {
      if (!matters[s] || !(own[s] || section.index === 0)) return;
      results.push({s, section, share: found[s] / wanted, score: (points[s] / wanted) * (found[s] / wanted)});
    });
    results.sort((a, b) => b.score - a.score);

    const best = results.slice(0, 150);
    for (const result of best) {
      const {labels, textIds} = result.section;
      const fits = labels.map((ids) => {
        const fit = fitOf(terms, ids);
        return {...fit, bonus: fit.typed * (0.35 * fit.covered + 0.15 * inOrder(terms, ids))};
      });
      const top = fits.reduce((a, b) => (b.bonus > a.bonus ? b : a));
      result.label = fits.indexOf(top);
      result.fit = top.typed;
      result.score += Math.max(top.bonus, 0.35 * inOrder(terms, textIds));
      if (pages[result.section.page].isEmpty) result.score *= EMPTY_PAGE;
    }
    // The same in the same order, otherwise as in the notes
    return best.sort((a, b) => b.score - a.score || a.s - b.s);
  }

  // ── Showing: the part of the text that fits, with the words marked ──────
  function marksIn(terms, text) {
    const marks = [];
    const sureOf = ({meanings}) => Math.max(...meanings.values());
    const known = terms.filter(({word, meanings}) => meanings.size && !SMALL_WORDS.has(word));
    for (const {word, start, end} of wordsOf(text)) {
      const id = byWord.get(word)?.id;
      let mark;
      for (const term of known) {
        const sure = term.meanings.get(id) ?? 0;
        const weight = sure * term.weight;
        if (sure < sureOf(term) * 0.6 || weight <= (mark?.weight ?? 0)) continue;
        const part = word.startsWith(term.word) && end - start === word.length;
        mark = {start, end: part ? start + term.word.length : end, weight, term: term.word};
      }
      if (mark) marks.push(mark);
    }
    for (const {equation, otherWay} of terms) {
      if (!equation) continue;
      const {text: same, places} = sameWay(text);
      for (const wanted of new Set([equation, otherWay])) {
        for (let at = same.indexOf(wanted); at >= 0; at = same.indexOf(wanted, at + wanted.length)) {
          const last = at + wanted.length - 1;
          marks.push({start: places[at], end: places[last] + 1, weight: 10, term: equation});
        }
      }
    }
    return marks.sort((a, b) => a.start - b.start || b.end - a.end);
  }

  // The most fitting piece of a text, not longer than that
  function pieceOf(terms, text, length) {
    const marks = marksIn(terms, text);
    let from = 0;
    let most = 0;
    marks.forEach((first, i) => {
      const seen = new Map();
      for (let j = i; j < marks.length && marks[j].end - first.start < length * 0.8; j++) {
        seen.set(marks[j].term, Math.max(seen.get(marks[j].term) ?? 0, marks[j].weight));
      }
      const sum = [...seen.values()].reduce((a, b) => a + b, 0);
      if (sum > most + 0.01) [most, from] = [sum, first.start];
    });
    // Start a few words earlier, in the same line
    const line = text.lastIndexOf('\n', from) + 1;
    let start = Math.max(line, from - Math.round(length / 5));
    if (start > line) {
      const space = text.indexOf(' ', start);
      start = space >= 0 && space < from ? space + 1 : from;
    }
    let end = Math.min(text.length, start + length);
    if (end < text.length) {
      const space = Math.max(text.lastIndexOf(' ', end), text.lastIndexOf('\n', end));
      if (space > start + length / 2) end = space;
    }
    return clean(text.slice(start, end), marks, start, start > line, end < text.length);
  }

  // Without the invisible signs. The marks have to move along.
  function clean(text, marks, offset = 0, cutBefore = false, cutAfter = false) {
    let result = cutBefore ? '…' : '';
    const places = [];
    for (const sign of text) {
      for (let i = 0; i < sign.length; i++) places.push(result.length);
      if (sign !== '\u2062') result += sign === '\n' ? ' ' : sign;
    }
    places.push(result.length);
    const at = (place) => places[Math.min(Math.max(place - offset, 0), text.length)];
    const moved = [];
    for (const {start, end} of marks) {
      const mark = {start: at(start), end: at(end)};
      const previous = moved[moved.length - 1];
      if (mark.end > mark.start && !(previous && mark.start < previous.end)) moved.push(mark);
    }
    return {text: result + (cutAfter ? '…' : ''), marks: moved};
  }

  // -> [{page, section, label, labelIs: 'title' | 'heading' | 'box', piece}]
  return function search(typed, {limit = 8, length = 70, perPage = Infinity} = {}) {
    const terms = termsFor(typed);
    if (!terms.length || !terms.some(({meanings, sections: places}) => meanings.size || places.size)) return [];
    const ranked = rank(terms);
    if (!ranked.length) return [];

    const {score: best} = ranked[0];
    const share = Math.max(...ranked.map((result) => result.share));
    const good = ranked.filter((result) => result.score > best * 0.3 && result.share > share * 0.5);

    // Not too much from one page, the others come after it. And a page called 'Variance'
    // with a heading 'Variance' in it is one result.
    const count = new Map();
    const names = new Set();
    const first = [];
    const later = [];
    for (const result of good) {
      const {labels, page} = result.section;
      const name = result.fit > 0.5 && `${page} ${labels[result.label]}`;
      if (name && names.has(name)) continue;
      names.add(name);
      const n = (count.get(result.section.page) ?? 0) + 1;
      count.set(result.section.page, n);
      (n > perPage ? later : first).push(result);
    }

    return [...first, ...later].slice(0, limit).map(({s, section, label, fit, score}) => {
      const name = label ? section.boxes[label - 1] : section.heading;

      return {
        id: s,
        page: pages[section.page],
        section,
        score,
        fit,
        labelIs: label ? 'box' : section.index ? 'heading' : 'title',
        label: clean(name, marksIn(terms, name)),
        piece: pieceOf(terms, section.text, length),
      };
    });
  };
}
