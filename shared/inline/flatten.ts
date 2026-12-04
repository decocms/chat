// The one way to read a message's text as plain words (mentions-as-links plan, §5): every reader that hands text to an
// LLM or to a plain consumer (router, read_room, MCP, CLI, mail, push, digests, previews, quotes, search snippets)
// reads it through flatText. scripts/message-text-check.ts fails on a read of message text anywhere else.
import { mentionLinks, type MentionKind } from "./mention";

/** The current name of a known id, without its `@` (an agent's full form `<handle>-<agent>`, a person's handle), or
 *  undefined: the link's own label is used. */
export type Names = (kind: MentionKind, id: string) => string | undefined;

/** `text` with each mention link written as `@<current name>` (or its label when the id is unknown). Text with no
 *  link comes back unchanged (the same string), so a prompt built from plain text keeps its hash. */
export function flatText(
  text: string,
  names?: Names | null,
  origin?: string,
): string;
export function flatText(
  text: string | null,
  names?: Names | null,
  origin?: string,
): string | null;
export function flatText(
  text: string | null | undefined,
  names?: Names | null,
  origin?: string,
): string | null | undefined;
export function flatText(
  text: string | null | undefined,
  names?: Names | null,
  origin?: string,
) {
  if (!text || !text.includes("[@")) return text;
  const links = mentionLinks(text, origin);
  if (!links.length) return text;
  let out = "",
    at = 0;
  for (const l of links) {
    const name = names?.(l.kind, l.id);
    out += text.slice(at, l.start) + (name ? `@${name}` : l.label);
    at = l.end;
  }
  return out + text.slice(at);
}

/** How long `text` is as people read it (flattened): what MESSAGE_TEXT_LIMIT counts. */
export const flatLength = (text: string, names?: Names | null) =>
  flatText(text, names).length;

/** `text` cut so its flattened length is at most `limit`, never inside a link (a link that does not fit is dropped
 *  whole). Plain text: text.slice(0, limit). */
export function clipText(
  text: string,
  limit: number,
  names?: Names | null,
): string {
  const links = text.includes("[@") ? mentionLinks(text) : [];
  if (!links.length) return text.slice(0, limit);
  let out = "",
    flat = 0,
    at = 0;
  for (const l of links) {
    const plain = text.slice(at, l.start);
    if (flat + plain.length >= limit) return out + plain.slice(0, limit - flat);
    out += plain;
    flat += plain.length;
    const shown = names?.(l.kind, l.id);
    const len = shown ? shown.length + 1 : l.label.length;
    if (flat + len > limit) return out;
    out += text.slice(l.start, l.end);
    flat += len;
    at = l.end;
  }
  return out + text.slice(at).slice(0, limit - flat);
}

/** Does a search term hit `text` as people read it? URLs are ignored (a search for "decocms" or a uid finds no
 *  mention), the labels are matched. Lowercase compare. */
export const searchableText = (text: string) =>
  flatText(text).replace(/https?:\/\/\S+/g, " ");

/** The first `n` characters (code points, as SQLite's substr counts them) of `text` read flat: a link is never cut in
 *  half, as `substr(text, 1, n)` in SQL would. */
export function flatChars(
  text: string | null | undefined,
  n: number,
  names?: Names | null,
): string {
  const flat = flatText(text ?? "", names);
  if (flat.length <= n) return flat;
  return Array.from(flat).slice(0, n).join("");
}
