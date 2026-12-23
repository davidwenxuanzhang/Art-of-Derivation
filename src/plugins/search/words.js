// What counts as a word, for the notes and for what somebody types. Both go through here,
// so 'Bayes’', "bayes'" and 'BAYES' are the same word, and 'MAT307' is 'MAT 307'.

const GREEK = new Map(
  `α alpha, β beta, γ gamma, δ delta, ε epsilon, ζ zeta, η eta, θ theta, ι iota, κ kappa,
   λ lambda, μ mu, ν nu, ξ xi, ο omicron, π pi, ρ rho, σ sigma, ς sigma, τ tau, υ upsilon,
   φ phi, χ chi, ψ psi, ω omega`
    .split(',')
    .map((pair) => pair.trim().split(' ')),
);

export const greekLetters = new Map([...GREEK].map(([letter, name]) => [name, letter]));
greekLetters.set('sigma', 'σ');

// 'Hôpital' -> 'hopital', 'Green’s' -> 'green', 'σ' -> 'sigma'
export function fold(word) {
  const plain = word
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]s?$/, '')
    .replace(/['’]/g, '');
  return GREEK.get(plain) ?? plain;
}

// 'Green’s 2nd' -> [{word: 'green', start: 0, end: 7}, {word: '2', …}, {word: 'nd', …}]
export function wordsOf(text) {
  const words = [];
  for (const match of text.matchAll(/[\p{L}\p{M}]+(?:['’]\p{L}+)*|\p{N}+/gu)) {
    const word = fold(match[0]);
    if (word) words.push({word, start: match.index, end: match.index + match[0].length});
  }
  return words;
}

// The same for one and for many: 'vectors' -> 'vector', 'identities' -> 'identity'. Not
// always a real word, 'matrices' and 'matrix', 'vertices' and 'vertex' both end in 'ix'.
export function singular(word) {
  if (word.length > 4 && /(?:ices|[ie]x)$/.test(word)) return word.replace(/(?:ices|[ie]x)$/, 'ix');
  if (word.length > 4 && /(?:um|[^e]a)$/.test(word)) return word.replace(/(?:um|a)$/, 'um');
  if (/[ey]s[ei]s$/.test(word)) return word.slice(0, -2) + 'is';
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 3 && /[^sui]s$/.test(word)) return word.slice(0, -1);
  return word;
}

// The part that related words share: 'integral', 'integrate', 'integration' -> 'integr'
const ENDINGS =
  /(?:ies|y|es?|is|s|us|ings?|ed|ions?|ati(?:ons?|ves?|ng)|at(?:es?|ed|ors?)|als?|ally|ives?|it(?:y|ies)|ly|ments?|[eo]rs?|[ai]ble|ic(?:s|al)?|ous(?:ly)?|[ae]n(?:t|ts|tly|ce|cy)|ness|i[sz](?:es?|ed|ing|ations?))$/;

export function stem(word) {
  let rest = word;
  for (let i = 0; i < 2; i++) {
    const shorter = rest.replace(ENDINGS, '');
    if (shorter.length < 5) break;
    rest = shorter;
  }
  return rest;
}
