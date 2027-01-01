import { readStarts, voiceWords } from "../../../shared/voiceWords";

/** A word of a message and when it starts, in ms. */
type Said = { word: string; start: number };
/** One caption: what is said from `start` to `end`. */
export type Phrase = { start: number; end: number; words: Said[] };

/** A caption is at most about two lines, and a new one starts after this silence. */
const PHRASE_LENGTH = 84;
const PHRASE_GAP_MS = 2000;
const ENDS = /[.!?…。！？]["'”’)\]]*$/u;

/** What a voice message says, phrase by phrase. None without the words' times (an old message). */
export function voicePhrases(
  text: string,
  words: readonly number[] | undefined,
  ms: number,
): Phrase[] {
  const spoken = voiceWords(text),
    starts = readStarts(words, spoken.length) ?? [],
    said = starts.map((start, index) => ({ word: spoken[index]!, start }));
  const out: Phrase[] = [];
  let length = 0;
  for (const one of said) {
    const now = out.at(-1),
      last = now?.words.at(-1);
    if (
      !now ||
      !last ||
      // Words with one time stay in one caption.
      (one.start !== last.start &&
        (ENDS.test(last.word) ||
          length + one.word.length > PHRASE_LENGTH ||
          one.start - last.start > PHRASE_GAP_MS))
    ) {
      if (now) now.end = one.start;
      out.push({ start: one.start, end: ms, words: [one] });
      length = one.word.length;
    } else {
      now.words.push(one);
      length += one.word.length + 1;
    }
  }
  // Two starts at one time would make a caption that lasts nothing.
  return out.map((one) => ({ ...one, end: Math.max(one.end, one.start + 10) }));
}

/** `00:01:05.250`, as WebVTT writes a time. */
function stamp(ms: number): string {
  const part = (value: number, size = 2) =>
    String(Math.floor(value)).padStart(size, "0");
  return `${part(ms / 3_600_000)}:${part((ms / 60_000) % 60)}:${part((ms / 1000) % 60)}.${part(ms % 1000, 3)}`;
}
// In a caption, `&` and `<` start a mark, and an empty line ends it.
const plain = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\s+/g, " ")
    .trim();

/** What is said at a moment, for a person who moves the position without the sound: with no markdown marks, which a screen
 *  reader would read. */
export const phraseAt = (phrases: readonly Phrase[], pos: number) =>
  phrases
    .filter((one) => one.start <= pos)
    .at(-1)
    ?.words.map((one) => one.word)
    .join(" ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*+|__|~~|`+/g, "");

/** The captions of a voice message, as the address of a WebVTT file. With the words' times: a caption for each phrase,
 *  and the time of each word in it. Without them: the whole text, for as long as the sound is. */
export function voiceCaptions(
  text: string,
  phrases: readonly Phrase[],
  ms: number,
): string {
  const cues = phrases.length
    ? phrases.map(
        ({ start, end, words }) =>
          `${stamp(start)} --> ${stamp(end)}\n${words
            .map((one, index) =>
              // A time in a caption is after its start, and after the one before.
              one.start > (words[index - 1]?.start ?? start) && one.start < end
                ? `<${stamp(one.start)}>${plain(one.word)}`
                : plain(one.word),
            )
            .join(" ")}`,
      )
    : [
        `${stamp(0)} --> ${stamp(Math.max(ms, 10))}\n${plain(voiceWords(text).join(" "))}`,
      ];
  // Half of an emoji (a text from another client, or cut at the limit) makes `encodeURIComponent` throw, and the whole
  // chat would stop. Not `toWellFormed()`: Safari before 16.4 and Firefox before 119 do not have it.
  const file = `WEBVTT\n\n${cues.join("\n\n")}\n`.replace(
    /\p{Surrogate}/gu,
    "\ufffd",
  );
  return `data:text/vtt;charset=utf-8,${encodeURIComponent(file)}`;
}
