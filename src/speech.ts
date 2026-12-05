// The text that a push gives to a voice (the `speech` field of src/fcm.ts): Android Auto reads the notification aloud,
// and a message in Markdown read aloud says "asterisk", "backtick" and full URLs. Pure (only shared/refs for the @tags), unit-tested
// (scripts/speech.test.ts).
import { parseRefs } from "../shared/refs";

/** At most this many characters: a short message to hear in the car, not the whole answer (Android Auto's MF-4). */
export const SPEECH_MAX = 300;
/** A cut at a sentence end must keep at least this share of SPEECH_MAX, else the cut goes at a word. */
const MIN_SENTENCE_SHARE = 0.4;

const SENTENCE_END = /[.!?…:;]$/;

/** Each @tag (shared/refs) as its name: "@dex" is read "dex", not "at dex". A tag in code stays. */
const withoutAt = (line: string) =>
  parseRefs(line)
    .reverse()
    .reduce((s, t) => s.slice(0, t.start) + s.slice(t.start + 1), line);

/** One line of Markdown as plain words: the marks go, the text of links and code stays, a bare URL is its host. */
function plainInline(line: string): string {
  return (
    withoutAt(line)
      // ![alt](url): the alt text; [text](url) and [text][ref]: the text.
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
      // <https://x.com/a>, then a bare URL: its host, without "www.".
      .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
      .replace(/\bhttps?:\/\/(?:www\.)?([^\s/?#)>\]]+)[^\s)>\]]*/g, "$1")
      // HTML tags.
      .replace(/<\/?[a-z][^>]*>/gi, "")
      // Inline code: its text, without the backticks.
      .replace(/`+([^`]*)`+/g, "$1")
      // Bold, italics, strikethrough. A lone "_" or "*" inside a word (snake_case, 2*3) stays.
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/~~(.+?)~~/g, "$1")
      .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=$|[\s.,;:!?)])/g, "$1$2")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** One line of a Markdown block as a phrase: headings, quotes, list marks and table pipes go. Empty = skip it. */
function phrase(line: string): string {
  const t = line.trim();
  // A table's separator row (|---|:--:|) and a horizontal rule say nothing.
  if (/^[\s|:-]+$/.test(t) && t.includes("|") && t.includes("-")) return "";
  if (/^([-*_])(\s*\1){2,}$/.test(t)) return "";
  const body = t
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(>\s?)+/, "")
    .replace(/^([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, "")
    // A table row (| a | b |): its cells, as a list. A "|" anywhere else stays.
    .replace(/^\|(.*)\|$/, (_, cells: string) =>
      cells.split(/\s*\|\s*/).map((c) => c.trim()).join(", "),
    );
  return plainInline(body);
}

/** Cut `text` to `max` characters at the end of a sentence, else at a word (with "…"). */
export function cutAtSentence(text: string, max = SPEECH_MAX): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max + 1);
  let end = -1;
  for (const m of head.matchAll(/[.!?…](?=\s|$)/g))
    if (m.index + 1 <= max) end = m.index + 1;
  if (end >= max * MIN_SENTENCE_SHARE) return text.slice(0, end).trim();
  const space = head.lastIndexOf(" ", max - 1);
  const cut = (space > 0 ? text.slice(0, space) : text.slice(0, max - 1)).replace(/[\s,;:.–-]+$/, "");
  return `${cut}…`;
}

/** A message in Markdown as short plain text to read aloud: no marks, a code block becomes "(código)" ("(code)" in
 *  English), a link keeps only its text, each line or list item ends as a sentence, and the whole is cut at a sentence
 *  end within `max` characters. */
export function toSpeech(markdown: string, en = false, max = SPEECH_MAX): string {
  const code = en ? "(code)" : "(código)";
  const lines = markdown
    .replace(/\r\n?/g, "\n")
    // A fenced code block, closed or not (a cut message), is one word. An indented block is not: agents indent lists.
    .replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*\1[^\n]*$|(?![\s\S]))/gm, `\n${code}\n`)
    .split("\n");
  const phrases: string[] = [];
  for (const line of lines) {
    const p = phrase(line);
    if (!p) continue;
    const sentence = SENTENCE_END.test(p) ? p : `${p}.`;
    // Two code blocks in a row are one "(código)".
    if (sentence !== `${code}.` || phrases.at(-1) !== sentence) phrases.push(sentence);
  }
  return cutAtSentence(phrases.join(" ").replace(/\s+/g, " ").trim(), max);
}

/** An agent's own `speech` (the `post` tool's, Message.speech): plain text to read aloud, ≤ SPEECH_MAX. It should
 *  come plain already; any Markdown or link that slips in goes the way toSpeech takes it out, a code block goes (a
 *  summary has no code to say), and a longer one is cut at a sentence end. Never refused: the post goes out anyway.
 *  Pure and the same in every language, so Book.agentPost needs no await. Not a string, or nothing left: undefined. */
export function agentSpeech(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const said = toSpeech(raw.slice(0, 4 * SPEECH_MAX), false, 4 * SPEECH_MAX)
    .replace(/\s*\(código\)\.?/g, "")
    .trim();
  return said ? cutAtSentence(said) : undefined;
}
