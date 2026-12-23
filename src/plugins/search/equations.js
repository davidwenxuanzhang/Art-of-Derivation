// Makes the same equation the same text, however it is written: 'x^2', 'x²' and 'x^{2}',
// or '1/x', '\frac{1}{x}' and '\dfrac1x'. Only for finding it, not for showing it.
import {greekLetters} from './words';

const COMMANDS = new Map(Object.entries({
  int: '∫', iint: '∫∫', iiint: '∫∫∫', oint: '∮', sum: '∑', prod: '∏', sqrt: '√',
  infty: '∞', infinity: '∞', partial: '∂', nabla: '∇', to: '→', rightarrow: '→',
  Rightarrow: '⇒', implies: '⟹', iff: '⟺', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠',
  ne: '≠', approx: '≈', equiv: '≡', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆',
  cup: '∪', cap: '∩', forall: '∀', exists: '∃', emptyset: '∅', varnothing: '∅', neg: '¬',
  pm: '±', mid: '∣', prime: "'", ldots: '…', cdots: '⋯', dots: '…', circ: '∘',
  varphi: 'φ', varepsilon: 'ε', cdot: '', times: '', left: '', right: '', quad: '',
  mathrm: '', mathbb: '', mathbf: '', mathcal: '', text: '', operatorname: '',
  displaystyle: '', limits: '', bar: '', vec: '', hat: '', tilde: '', boldsymbol: '',
}));
// These are understood without a \ in front of them
const TYPED = new Set(['int', 'sum', 'sqrt', 'infinity', 'infty', ...greekLetters.keys()]);
const SIGNS = {'<=': '≤', '>=': '≥', '!=': '≠', '=>': '⟹', '->': '→'};
const SAME = {'−': '-', '–': '-', '’': "'", '′': "'", '″': "''", '|': '∣', '⋯': '…', 'ϕ': 'φ', 'ϵ': 'ε'};
const IGNORED = /[\s()[\]{}_·⋅×*\\,&$\u200b\u2061\u2062\p{M}]/u;
const RAISED = /[⁰¹²³⁴-⁹⁺⁻⁼⁽⁾ᴬ-ᵡᶜᶠᶻʰʲʳˢʷˣʸⁿⁱ]/;
const LOWERED = /[₀-₎ₐ-ₜᵢᵣᵤᵥ]/;

const translate = (typed) =>
  typed
    .replace(/<=|>=|!=|=>|->/g, (sign) => SIGNS[sign])
    .replace(/\\[dt]?frac\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|.)/g, '$1/')
    .replace(/(\\?)([a-zA-Z]+)/g, (all, slash, name) =>
      slash || TYPED.has(name)
        ? COMMANDS.get(name) ?? greekLetters.get(name.toLowerCase()) ?? name
        : all,
    );

// -> {text, places}. places[i] is where the letter i of the new text was in the old one
export function sameWay(text) {
  let result = '';
  const places = [];
  let raised = false;
  for (let i = 0; i < text.length; i++) {
    const sign = text[i];
    if (IGNORED.test(sign)) continue;
    const isRaised = RAISED.test(sign);
    let plain = isRaised || LOWERED.test(sign) || /[ℂ-ℤ]/.test(sign) ? sign.normalize('NFKD') : sign;
    plain = (SAME[plain] ?? plain).toLowerCase();
    if (/[()]/.test(plain)) plain = '';
    if (isRaised && !raised) plain = `^${plain}`;
    raised = isRaised;
    for (const letter of plain) {
      result += letter;
      places.push(i);
    }
  }
  return {text: result, places};
}

const OPERATOR = /[\^=\\+<>*_|∫∮∑∏√∂∇≤≥≠≈≡→∞∈∉⊂⊆∪∩∀∃⟹⟺±∣′'²³⁻ⁿ/!]/;
const NAMES = /^(?:sin|cos|tan|cot|sec|csc|arc\w+|ln|log|exp|lim|max|min|det|d[a-z]|int|sum|sqrt)$/i;

// What is typed can be words, an equation, or both: 'derivative of x^2'
// -> {words: 'derivative of', equations: ['x^2']}
export function separate(typed) {
  const words = [];
  const equations = [];
  let now = [];
  const finish = () => {
    const text = now.join(' ');
    // Not a date, nor 'and/or', nor 'Green's'
    const isEquation =
      OPERATOR.test(text.replace(/\p{L}{2}['’]|['’]\p{L}/gu, '')) &&
      !/^\s*[\d/]+\s*$/.test(text) &&
      !/^\p{L}{2,}(?:[/+]\p{L}{2,})+$/u.test(text);
    const equation = isEquation ? sameWay(translate(text)).text : '';
    if (equation.length > 1) equations.push(equation);
    else words.push(...(equation ? [equation] : now));
    now = [];
  };
  for (const piece of typed.split(/\s+/).filter(Boolean)) {
    const isWord = /^\p{L}['’\p{L}-]+[.,;:?!]*$/u.test(piece) && !NAMES.test(piece);
    if (isWord) {
      finish();
      words.push(piece);
    } else {
      now.push(piece);
    }
  }
  finish();
  return {words: words.join(' '), equations};
}
