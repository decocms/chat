// The one way to read a message's text as plain words (mentions-as-links plan, §5): every reader that hands text to an
// LLM or to a plain consumer (router, read_room, MCP, CLI, mail, push, digests, previews, quotes, search snippets)
// reads it through flatText. scripts/message-text-check.ts fails on a read of message text anywhere else.
import { mentionLinks, type MentionKind } from "./mention";
import { timeLinks, utcLabel } from "./time";

/** The current name of a known id, without its `@` (an agent's full form `<handle>-<agent>`, a person's handle), or
 *  undefined: the link's own label is used. */
export type Names = (kind: MentionKind, id: string) => string | undefined;

/** Each mention link and time token in `text`, in order, with what it reads as flat. */
/** How a time token reads flat: the short UTC form by default; `null` keeps the token as written (an editor, so a save
 *  keeps the instant). */
export type TimeText = ((ms: number) => string) | null;
function pieces(
  text: string,
  names?: Names | null,
  origin?: string,
  time?: TimeText,
): { start: number; end: number; shown: string }[] {
  const out: { start: number; end: number; shown: string }[] = [];
  if (text.includes("[@"))
    for (const l of mentionLinks(text, origin)) {
      const name = names?.(l.kind, l.id);
      out.push({
        start: l.start,
        end: l.end,
        shown: name ? `@${name}` : l.label,
      });
    }
  if (time !== null)
    for (const t of timeLinks(text))
      if (!out.some((p) => t.start < p.end && p.start < t.end))
        out.push({
          start: t.start,
          end: t.end,
          shown: (time ?? utcLabel)(t.ms),
        });
  return out.sort((a, b) => a.start - b.start);
}
const hasPieces = (text: string) =>
  text.includes("[@") || text.includes("/time/");

/** `text` with each mention link written as `@<current name>` and each time token as its UTC form (or `time`'s).
 *  Formerly: `text` with each mention link written as `@<current name>` (or its label when the id is unknown). Text with no
 *  link comes back unchanged (the same string), so a prompt built from plain text keeps its hash. */
export function flatText(
  text: string,
  names?: Names | null,
  origin?: string,
  time?: TimeText,
): string;
export function flatText(
  text: string | null,
  names?: Names | null,
  origin?: string,
  time?: TimeText,
): string | null;
export function flatText(
  text: string | null | undefined,
  names?: Names | null,
  origin?: string,
  time?: TimeText,
): string | null | undefined;
export function flatText(
  text: string | null | undefined,
  names?: Names | null,
  origin?: string,
  time?: TimeText,
) {
  if (!text || !hasPieces(text)) return text;
  const links = pieces(text, names, origin, time);
  if (!links.length) return text;
  let out = "",
    at = 0;
  for (const l of links) {
    out += text.slice(at, l.start) + l.shown;
    at = l.end;
  }
  return out + text.slice(at);
}

/** `text` with each person's mention link written as its label (no id of a person left in it) and each agent's link
 *  kept, so a reader names the agent by its id under its current name (relabelLinks, flatText with names). Text with
 *  no person link comes back unchanged. */
export function flatPeople(text: string): string;
export function flatPeople(
  text: string | null | undefined,
): string | null | undefined;
export function flatPeople(text: string | null | undefined) {
  if (!text || !text.includes("[@")) return text;
  let out = "",
    at = 0;
  for (const l of mentionLinks(text)) {
    if (l.kind !== "person") continue;
    out += text.slice(at, l.start) + l.label;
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
  const links = hasPieces(text) ? pieces(text, names) : [];
  if (!links.length) return text.slice(0, limit);
  let out = "",
    flat = 0,
    at = 0;
  for (const l of links) {
    const plain = text.slice(at, l.start);
    if (flat + plain.length >= limit) return out + plain.slice(0, limit - flat);
    out += plain;
    flat += plain.length;
    const len = l.shown.length;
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

/** `spans` of the stored `text` (a message's refs: [start, end) of each mention) moved onto its flat reading, the text
 *  flatText gives with the same `names` and `origin`: read_room hands the flat text, so its refs point into it. A span
 *  that is a link becomes the `@name` it reads as; one outside the links shifts by what the links before it lost. */
export function flatSpans<T extends { start: number; end: number }>(
  text: string,
  spans: readonly T[],
  names?: Names | null,
  origin?: string,
): T[] {
  const links = hasPieces(text) ? pieces(text, names, origin) : [];
  if (!links.length) return [...spans];
  // Each link's raw start, raw end and flat start, flat end.
  const moved: { start: number; end: number; from: number; to: number }[] = [];
  let shift = 0;
  for (const l of links) {
    const shown = l.shown;
    moved.push({
      start: l.start,
      end: l.end,
      from: l.start + shift,
      to: l.start + shift + shown.length,
    });
    shift += shown.length - (l.end - l.start);
  }
  const at = (i: number) => {
    let delta = 0;
    for (const m of moved) {
      if (i < m.start) break;
      if (i < m.end) return m.from;
      delta = m.to - m.end;
    }
    return i + delta;
  };
  return spans.map((s) => {
    const link = moved.find((m) => m.start === s.start && m.end === s.end);
    return link
      ? { ...s, start: link.from, end: link.to }
      : { ...s, start: at(s.start), end: at(s.end) };
  });
}

/** `text` with each mention link's label set to the current name (`[@<name>](<url>)`, the URL as written): a copy or a
 *  quote that keeps the links shows who they are now. A link to an unknown id keeps its label. */
export function relabelLinks(
  text: string,
  names?: Names | null,
  origin?: string,
): string {
  if (!names || !text.includes("[@")) return text;
  let out = "",
    at = 0;
  for (const l of mentionLinks(text, origin)) {
    const name = names(l.kind, l.id);
    out += text.slice(at, l.start);
    out += name ? `[@${name}](${l.url})` : text.slice(l.start, l.end);
    at = l.end;
  }
  return out + text.slice(at);
}
