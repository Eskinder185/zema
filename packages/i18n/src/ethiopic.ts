/**
 * Ethiopic (Ge'ez script) utilities. Ge'ez *language* content uses the BCP-47
 * tag `gez`; Amharic uses `am`. Both use the Ethiopic script (`Ethi`).
 */

/** Ethiopic, Ethiopic Supplement, Ethiopic Extended, Extended-A, Extended-B. */
const ETHIOPIC_RE = /[ሀ-፿ᎀ-᎟ⶀ-⷟꬀-꬯]|\uD839[\uDFE0-\uDFFF]/u;
const ETHIOPIC_GLOBAL_RE = /[ሀ-፿ᎀ-᎟ⶀ-⷟꬀-꬯]/gu;

export function containsEthiopic(text: string): boolean {
  return ETHIOPIC_RE.test(text);
}

/** Share of letters that are Ethiopic (0..1), ignoring whitespace/punctuation/digits. */
export function ethiopicRatio(text: string): number {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) return 0;
  return (text.match(ETHIOPIC_GLOBAL_RE)?.length ?? 0) / letters;
}

const ONES = ['', '፩', '፪', '፫', '፬', '፭', '፮', '፯', '፰', '፱'];
const TENS = ['', '፲', '፳', '፴', '፵', '፶', '፷', '፸', '፹', '፺'];
const HUNDRED = '፻';
const TEN_THOUSAND = '፼';

function belowHundred(n: number): string {
  return TENS[Math.floor(n / 10)]! + ONES[n % 10]!;
}

/**
 * Converts a positive integer to Ethiopic (Ge'ez) numerals, e.g. 1 → ፩, 100 → ፻,
 * 2026 → ፳፻፳፮. Used for liturgical-style numbering of lessons and verses.
 */
export function toEthiopicNumeral(value: number): string {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError('Ethiopic numerals represent positive integers');
  // Split into base-100 groups, least significant first.
  const groups: number[] = [];
  for (let n = value; n > 0; n = Math.floor(n / 100)) groups.push(n % 100);
  let out = '';
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]!;
    const isTopGroup = i === groups.length - 1;
    // A leading "1" before ፻ / ፼ is omitted (፻ = 100, not ፩፻).
    if (g !== 0 && !(g === 1 && isTopGroup && i > 0)) out += belowHundred(g);
    if (i > 0 && (g !== 0 || i % 2 === 0)) out += i % 2 === 1 ? HUNDRED : TEN_THOUSAND;
  }
  return out;
}
