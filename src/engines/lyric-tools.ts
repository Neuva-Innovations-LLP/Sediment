/**
 * engines/lyric-tools.ts
 *
 * The Lyric pad's helpers for writing to a melody (English lyrics):
 * - syllables per line, so verses line up with each other and the tune,
 * - the rhyme scheme (A, B, A, B…), from how each line's last word ends.
 *
 * Both are estimates from spelling, with no dictionary, so they work
 * offline on any word, including made-up ones: right for most words,
 * occasionally one off. Pure, so it's unit-tested.
 */

/** Words whose syllables the rules get wrong, with the right count. */
const SYLLABLE_EXCEPTIONS: Record<string, number> = {
  every: 2, everything: 3, evening: 2, different: 3, family: 3, heaven: 2, seven: 2, fire: 1, hour: 1, our: 1, flower: 2, power: 2,
  people: 2, little: 2, maybe: 2, someone: 2, somewhere: 2, sometimes: 2, something: 2, forever: 3, area: 3, idea: 3, being: 2,
  science: 2, quiet: 2, poem: 2, lion: 2, riot: 2, diamond: 2, business: 2, beautiful: 3, really: 2, real: 1, one: 1, once: 1,
  were: 1, there: 1, where: 1, here: 1, more: 1, are: 1, love: 1, gone: 1, done: 1, come: 1, some: 1, eye: 1, eyes: 1, bye: 1,
};

/** Letters and apostrophes of a word, lower case ("Don't!" → "don't"). */
export function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z']/g, '');
}

/** Syllables in one word (at least 1 for any word with letters). */
export function countSyllables(rawWord: string): number {
  const word = normalizeWord(rawWord).replace(/'/g, '');
  if (word.length === 0) return 0;
  const exception = SYLLABLE_EXCEPTIONS[word];
  if (exception !== undefined) return exception;
  if (word.length <= 3) return 1;

  let stem = word;
  // Silent endings: "made", "makes", "named" (but not "table", "wanted", "glasses").
  stem = stem.replace(/(?:[^laeiouy]es|[^laeiouy]e)$/, (ending) => ending[0]);
  stem = stem.replace(/([^dt])ed$/, '$1');
  stem = stem.replace(/^y/, '');
  const vowelGroups = stem.match(/[aeiouy]+/g)?.length ?? 0;
  // Common two-vowel spellings said as two syllables: "ia" (piano), "io" (radio), "eo" (video), "ua" (usual).
  const hiatus = stem.match(/(?:ia|io|eo|ua|ie(?=r$|t$))/g)?.length ?? 0;
  return Math.max(1, vowelGroups + hiatus);
}

/** Syllables in a line of text. */
export function countLineSyllables(line: string): number {
  return line.split(/[\s\-–—/]+/).reduce((total, word) => total + countSyllables(word), 0);
}

/** Spellings that sound alike at the end of a word, folded together for rhyming. */
const SOUND_FOLDS: [RegExp, string][] = [
  [/eart$/, 'art'],
  [/igh(t?)$/, 'ai$1'],
  [/([^aeiou])y$/, '$1ai'],
  [/ie$/, 'ai'],
  [/ee$|ea$|ey$|e$/, 'ee'],
  [/ow$/, 'oh'],
  [/oa(\w*)$/, 'oh$1'],
  [/ough$/, 'oh'],
  [/ue$|ew$|oo$/, 'oo'],
  [/ck$/, 'k'],
  [/ph/, 'f'],
  [/(\w)\1$/, '$1'],
];

/**
 * A key that two words share when they rhyme: the last vowel sound and what
 * follows it, with common spellings folded together ("night" and "bite" both
 * give "ait"; "away" and "day" give "ai"). Null for an empty word.
 */
export function getRhymeKey(rawWord: string): string | null {
  let word = normalizeWord(rawWord).replace(/'/g, '');
  if (!word) return null;
  // Silent e makes the vowel before it long: "bite" → "bait", "made" → "maid".
  word = word.replace(/([aeiou])([^aeiouy]{1,2})e$/, (_, vowel: string, consonants: string) => `${{ a: 'ai', e: 'ee', i: 'ai', o: 'oh', u: 'oo' }[vowel] ?? vowel}${consonants}`);
  for (const [pattern, replacement] of SOUND_FOLDS) word = word.replace(pattern, replacement);
  const match = /[aeiouy]+[^aeiouy]*$/.exec(word);
  return match ? match[0].replace(/^y/, 'ai') : word;
}

/** One analysed line. */
export interface LyricLine {
  text: string;
  syllables: number;
  /** A, B, C… shared by lines that rhyme; null for blank lines or lines that rhyme with nothing. */
  rhymeLetter: string | null;
}

/** Last word of a line, ignoring trailing punctuation. */
function getLastWord(line: string): string {
  const words = line.trim().split(/\s+/).map(normalizeWord).filter(Boolean);
  return words[words.length - 1] ?? '';
}

/**
 * Syllables and rhyme letters for every line. Letters are given in order of
 * first appearance, only to endings that occur on two or more lines.
 */
export function analyseLyrics(text: string): LyricLine[] {
  const lines = text.split('\n');
  const keys = lines.map((line) => (line.trim() ? getRhymeKey(getLastWord(line)) : null));
  const counts = new Map<string, number>();
  for (const key of keys) if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  const letters = new Map<string, string>();
  return lines.map((line, index) => {
    const key = keys[index];
    let rhymeLetter: string | null = null;
    if (key && (counts.get(key) ?? 0) >= 2) {
      if (!letters.has(key)) letters.set(key, String.fromCharCode(65 + (letters.size % 26)));
      rhymeLetter = letters.get(key) ?? null;
    }
    return { text: line, syllables: line.trim() ? countLineSyllables(line) : 0, rhymeLetter };
  });
}
