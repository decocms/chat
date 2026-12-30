// Text to mention tokens: the only place that holds a mention regex (scripts/mention-regex-check.ts fails on one
// anywhere else). The grammar (refs plan, PR 2): `@tag` at the start, after whitespace, `(` or a markdown or quote mark (TOKEN); a tag's trailing
// `.` and `-` stay text (`@ana.` names ana); nothing in code (inline `code` or a fenced block) is a tag; a tag on a
// quote line (`> `) is `quoted`: it can notify, never address (a pasted quote does not wake the paster's agent).
import { foldHandle } from "../mention";

// After the start, whitespace, `(`, or markdown and punctuation that opens a span (`**@ana**`, `_@ana_`, `~@ana~`,
// `"@ana"`, `'@ana'`, `“@ana”`, `|@ana|` in a table, `>@ana`, `[@ana]`), never after a letter or digit (an email, a
// URL's `user@host`). A mention link's own label (`[@ana](…)`) is the link, not a tag.
// `_` counts only when it opens italic (`a_@b` is a word char, then the @, as in an email).
const TOKEN = /(?<=^|[\s(*~"'“|>\[]|(?<![\p{L}\p{N}_])_)@([\p{L}\p{N}._-]+)/gu;

/** One `@tag` in a text: `raw` without the `@`, `key` = foldHandle(raw), `start` = index of the `@`, `end` exclusive.
 *  `quoted`: the tag is on a quote line (`> `). */
export type Token = {
  raw: string;
  key: string;
  start: number;
  end: number;
  quoted: boolean;
};

/** The [start, end) ranges of a text that hold code: fenced blocks (``` or ~~~, an open fence runs to the end) and
 *  inline `code` spans (a run of backticks up to the next run of the same length on the line). */
export function codeRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  let at = 0,
    fence = "",
    fenceStart = 0;
  for (const line of text.split("\n")) {
    const start = at,
      end = at + line.length;
    at = end + 1;
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (
        mark &&
        mark[0] === fence[0] &&
        mark.length >= fence.length &&
        !line.trim().slice(mark.length).trim()
      ) {
        out.push([fenceStart, end]);
        fence = "";
      }
      continue;
    }
    if (mark) {
      fence = mark;
      fenceStart = start;
      continue;
    }
    for (const m of line.matchAll(/(`+)(?:[^`]|[^`][^]*?[^`])\1(?!`)/g))
      out.push([start + m.index, start + m.index + m[0].length]);
  }
  if (fence) out.push([fenceStart, text.length]);
  return out;
}

/** Every `@tag` in a text, in order, outside code. */
export function parseRefs(text: string): Token[] {
  const out: Token[] = [];
  if (!text.includes("@")) return out;
  const code = /`|~~~/.test(text) ? codeRanges(text) : [];
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index;
    // `_@ana_` (italic): the closing `_` is markdown, not the tag's.
    const raw = (
      text[start - 1] === "_" ? m[1]!.replace(/_+$/, "") : m[1]!
    ).replace(/[.-]+$/, "");
    if (!raw || code.some(([a, b]) => start >= a && start < b)) continue;
    if (text[start - 1] === "[" && /^[^\]\n]*\]\(/.test(text.slice(start)))
      continue;
    const line = text.slice(text.lastIndexOf("\n", start - 1) + 1, start);
    out.push({
      raw,
      key: foldHandle(raw),
      start,
      end: start + raw.length + 1,
      quoted: /^ {0,3}>/.test(line),
    });
  }
  return out;
}

/** The raw tags (no `@`, not folded), in order. Each caller folds them as it always did. */
export const mentionTags = (text: string) => parseRefs(text).map((t) => t.raw);

/** The tags that can address an agent: not on a quote line. */
export const addressTags = (text: string) =>
  parseRefs(text)
    .filter((t) => !t.quoted)
    .map((t) => t.raw);

/** addressTags lowercased, accents folded: the @handles in a text that can address an agent (router, roles). */
export const addressHandles = (text: string) =>
  addressTags(text).map((t) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, ""),
  );

/** The `@tag` being typed at the end of `before` (the composer's picker): `(^|\s)@partial$`, the partial may be empty. */
export const openMention = (before: string) =>
  /(^|\s)@([\p{L}\p{N}._-]*)$/u.exec(before);

/** A leading `@tag` with an optional `,` or `:` and the space after it (a line said to someone), removed. */
export const stripLeadingMention = (text: string) =>
  text.replace(/^@[\p{L}\p{N}._-]+[,:]?\s+/u, "");

/** The router's reading of tags (src/router-jev.ts): `@tag` not after a word character or `.`, trailing punctuation
 *  dropped, lowercased. */
export const routerTags = (text: string) =>
  [...text.matchAll(/(?<![\w.])@([\p{L}\p{N}_.-]+)/gu)].map((t) =>
    t[1]!.replace(/[.,:;!?-]+$/, "").toLowerCase(),
  );

/** The @tags that a "cc" copies in ("cc @ana", "cc: @ana @bruno"), as routerTags reads them. */
export function copiedTags(text: string) {
  const runs = [
    ...text.matchAll(
      /(?<![\p{L}\p{N}])cc:?\s+((?:@[\p{L}\p{N}_.-]+[\s,]*)+)/giu,
    ),
  ].map((r) => r[1]!);
  return new Set(
    runs.flatMap((r) =>
      [...r.matchAll(/@([\p{L}\p{N}_.-]+)/gu)].map((t) =>
        t[1]!.replace(/[.,:;!?-]+$/, "").toLowerCase(),
      ),
    ),
  );
}

/** Does `text` hold `@name` followed by a word boundary, any case (a line asking someone by name)? */
export const atNameIn = (text: string, name: string) =>
  new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(
    text,
  );
