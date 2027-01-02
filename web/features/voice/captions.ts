import { flatText } from "../../../shared/inline/flatten";
import { FENCE_LINE, INLINE_MARK } from "../../../shared/inlineMarks";
import { readStarts } from "../../../shared/voiceWords";

/** A word of a message and when it starts, in ms. */
type Said = { word: string; start: number };
/** One caption: what is said from `start` to `end`. */
export type Phrase = { start: number; end: number; words: Said[] };

/** A caption is at most about two lines, and a new one starts after this silence. */
const PHRASE_LENGTH = 84;
const PHRASE_GAP_MS = 2000;
const ENDS = /[.!?…。！？]["'”’)\]]*$/u;

const captionMark = new RegExp(INLINE_MARK);

/** Keep the spoken part of an inline mark at the same source offsets as its word times. */
function captionSource(line: string): string {
  let spoken = "";
  let at = 0;
  for (const match of line.matchAll(captionMark)) {
    const { label, code, strong, u, del, em, star } = match.groups!;
    const body = label ?? code ?? strong ?? u ?? del ?? em ?? star ?? "";
    const prefix =
      strong !== undefined || u !== undefined || del !== undefined ? 2 : 1;
    const visible =
      label !== undefined || code !== undefined ? body : captionSource(body);
    spoken += line.slice(at, match.index) + " ".repeat(prefix) + visible;
    spoken += " ".repeat(match[0].length - prefix - body.length);
    at = match.index + match[0].length;
  }
  return spoken + line.slice(at);
}

function captionLine(line: string): string[] {
  const spoken = captionSource(line);
  return Array.from(line.matchAll(/\S+/g), ({ 0: word, index }) =>
    spoken.slice(index, index + word.length).replaceAll(" ", ""),
  );
}

/** Hide the transcript's markup while keeping the indices of its stored word times. */
export function captionTokens(text: string): string[] {
  const lines = flatText(text).split("\n");
  const tokens: string[] = [];
  const words = (line: string) => line.match(/\S+/g) ?? [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const close = FENCE_LINE.test(line)
      ? lines.findIndex((next, at) => at > index && /^```\s*$/.test(next))
      : -1;
    if (close > index) {
      tokens.push(...words(line).map(() => ""));
      for (const code of lines.slice(index + 1, close))
        tokens.push(...words(code));
      tokens.push("");
      index = close;
      continue;
    }
    const lineTokens = captionLine(line);
    if (/^>(?: |$)/.test(line)) lineTokens[0] = "";
    tokens.push(...lineTokens);
  }
  return tokens;
}

/** The visible words, with the times of their own tokens in the stored transcript. */
export function spokenVoiceWords(
  text: string,
  words: readonly number[] | undefined,
): Said[] {
  const tokens = captionTokens(text);
  const starts = readStarts(words, tokens.length) ?? [];
  return starts.flatMap((start, index) => {
    const word = tokens[index];
    return word ? [{ word, start }] : [];
  });
}

/** What a voice message says, phrase by phrase. None without the words' times (an old message). */
export function voicePhrases(
  text: string,
  words: readonly number[] | undefined,
  ms: number,
): Phrase[] {
  const said = spokenVoiceWords(text, words);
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
    .join(" ");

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
        `${stamp(0)} --> ${stamp(Math.max(ms, 10))}\n${plain(captionTokens(text).join(" "))}`,
      ];
  // Half of an emoji (a text from another client, or cut at the limit) makes `encodeURIComponent` throw, and the whole
  // chat would stop. Not `toWellFormed()`: Safari before 16.4 and Firefox before 119 do not have it.
  const file = `WEBVTT\n\n${cues.join("\n\n")}\n`.replace(
    /\p{Surrogate}/gu,
    "\ufffd",
  );
  return `data:text/vtt;charset=utf-8,${encodeURIComponent(file)}`;
}
