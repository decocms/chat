// Text to mention tokens: the only place that holds a mention regex (scripts/mention-regex-check.ts fails on one
// anywhere else). PR 1 of the refs plan is a pure extraction: these are today's regexes, unchanged, so every caller
// reads the same tokens it read before. The new grammar (trailing `.`/`-`, code spans, quote lines) is its own change.
import { foldHandle } from "../mention";

/** Today's grammar: `@tag` at the start, after whitespace or after `(`. Group 1 is what comes before the `@`. */
export const MENTION_SOURCE = String.raw`(^|[\s(])@([\p{L}\p{N}._-]+)`;

/** One `@tag` in a text: `raw` without the `@`, `key` = foldHandle(raw), `start` = index of the `@`, `end` exclusive. */
export type Token = { raw: string; key: string; start: number; end: number };

/** Every `@tag` in a text, in order. */
export function parseRefs(text: string): Token[] {
  const out: Token[] = [];
  if (!text.includes("@")) return out;
  for (const m of text.matchAll(new RegExp(MENTION_SOURCE, "gu"))) {
    const start = m.index + m[1]!.length;
    out.push({
      raw: m[2]!,
      key: foldHandle(m[2]!),
      start,
      end: start + m[2]!.length + 1,
    });
  }
  return out;
}

/** The raw tags (no `@`, not folded), in order. Each caller folds them as it always did. */
export const mentionTags = (text: string) => parseRefs(text).map((t) => t.raw);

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
