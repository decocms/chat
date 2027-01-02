// When each word of a voice message's text was said. Only numbers go with the message (shared/room.ts VoiceSchema
// `words`), never the words: the text is the message's own, so an edit leaves no old word behind.
import { MESSAGE_TEXT_LIMIT, VOICE_MAX_MS } from "./composition";
import { flatText } from "./inline/flatten";

/** The most words that a message can have: one letter and one space each. */
export const VOICE_WORDS_MAX = MESSAGE_TEXT_LIMIT / 2;
/** The longest time of a list, in hundredths of a second. */
export const VOICE_WORD_STEP = VOICE_MAX_MS / 10;

/** The words of a text as people read it: what is between two spaces. A language with no spaces has one per phrase. */
export const voiceWords = (text: string): string[] =>
  flatText(text).split(/\s+/).filter(Boolean);

/** The starts (in ms, in order) as they are stored: hundredths of a second, each one from the one before. Words with the
 *  same start are marked together: a phrase, when the model gave no time for each of its words. */
export function packStarts(starts: readonly number[]): number[] {
  let last = 0;
  return starts.map((start) => {
    const at = Math.max(last, Math.round(Math.min(start, VOICE_MAX_MS) / 10)),
      step = at - last;
    last = at;
    return step;
  });
}
/** When each of `count` words starts, in ms. None for a list that is not of this text. */
export function readStarts(
  words: readonly number[] | undefined,
  count: number,
): number[] | undefined {
  if (!count || words?.length !== count) return;
  let at = 0;
  return words.map((step) => (at += step) * 10);
}

const plain = (word: string) =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") || word;
/** Which word of `to` is which word of `from`, in order: the longest list of equal words (marks and capitals do not
 *  count). */
function pairs(from: readonly string[], to: readonly string[]) {
  const a = from.map(plain),
    b = to.map(plain),
    found: [number, number][] = [];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head])
    found.push([head, head++]);
  let endA = a.length,
    endB = b.length;
  const tail: [number, number][] = [];
  while (endA > head && endB > head && a[endA - 1] === b[endB - 1])
    tail.unshift([--endA, --endB]);
  const width = endB - head + 1,
    // best[i * width + j]: the equal words in what is left from i and j.
    best = new Uint16Array((endA - head + 1) * width);
  for (let i = endA - head - 1; i >= 0; i--)
    for (let j = width - 2; j >= 0; j--)
      best[i * width + j] =
        a[head + i] === b[head + j]
          ? best[(i + 1) * width + j + 1]! + 1
          : Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
  for (let i = 0, j = 0; head + i < endA && head + j < endB;)
    if (a[head + i] === b[head + j]) found.push([head + i++, head + j++]);
    else if (best[(i + 1) * width + j]! >= best[i * width + j + 1]!) i++;
    else j++;
  return [...found, ...tail];
}

/** The starts of `from` for the words of `to`. A word that is in both keeps its time. Words in the place of others take
 *  their times. A word that was only added has the time of the next one (the last ones: of the one before), so the two
 *  are marked together. `kept` is how many words are in both. */
export function moveStarts(
  from: readonly string[],
  starts: readonly number[],
  to: readonly string[],
): { starts: number[]; kept: number } {
  const same = pairs(from, to),
    out: number[] = [];
  let a = 0;
  for (const [nextA, nextB] of [...same, [from.length, to.length] as const]) {
    const added = nextB - out.length,
      gone = nextA - a;
    for (let n = 0; n < added; n++)
      out.push(
        gone
          ? starts[a + Math.floor((n * gone) / added)]!
          : (starts[nextA] ?? starts.at(-1) ?? 0),
      );
    if (nextA < from.length) out.push(starts[nextA]!);
    a = nextA + 1;
  }
  return { starts: out, kept: same.length };
}

/** A stored list for a changed text (an edit, a cut, a mention that became a link). None when the list is not of the old
 *  text, or when less than half of the new words were said: a wrong mark is worse than none. */
export function moveWords(
  words: readonly number[] | undefined,
  from: string,
  to: string,
): number[] | undefined {
  const said = voiceWords(from),
    starts = readStarts(words, said.length);
  if (!starts) return;
  const now = voiceWords(to),
    moved = moveStarts(said, starts, now);
  return now.length && moved.kept * 2 >= now.length
    ? packStarts(moved.starts)
    : undefined;
}
