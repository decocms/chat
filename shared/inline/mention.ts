// Mentions as links (mentions-as-links plan, §2): `[@label](https://…/a/<id>)` names an agent, `[@label](…/u/<uid>)`
// a person. The only place with the link-mention regex (scripts/mention-regex-check.ts fails on one elsewhere). The
// id is what counts; the label is only a fallback for a reader that does not know the id.
import { codeRanges, parseRefs } from "../refs/parse";
import { agentUrl, entityOf, personUrl } from "./urls";

export type MentionKind = "agent" | "person";
/** One mention link in a text: `start`/`end` span the whole `[@label](url)`; `label` is unescaped and starts with `@`;
 *  `quoted`: on a quote line (`> `), so it can notify but never address. */
export type MentionLink = {
  kind: MentionKind;
  id: string;
  label: string;
  url: string;
  start: number;
  end: number;
  quoted: boolean;
};

/** `[@label](http…)`: a label of 1-64 characters (`\]` and `\\` escaped) and a URL with no space or `)`. */
const LINK = /\[(@(?:[^\]\\\n]|\\.){1,64})\]\((https?:\/\/[^\s)]+)\)/g;
const unescape = (label: string) => label.replace(/\\(.)/g, "$1");
const escape = (label: string) => label.replace(/[\\[\]]/g, "\\$&");

/** The markdown links in a text that are mentions: a `@` label and an `/a/:id` or `/u/:uid` URL on our origins (or
 *  `origin`). Not in code, not escaped (`\[`), not an image (`![`). In order. */
export function mentionLinks(text: string, origin?: string): MentionLink[] {
  const out: MentionLink[] = [];
  if (!text.includes("[@")) return out;
  const code = /`|~~~/.test(text) ? codeRanges(text) : [];
  for (const m of text.matchAll(LINK)) {
    const start = m.index;
    if (text[start - 1] === "!") continue;
    let slashes = 0;
    for (let i = start - 1; i >= 0 && text[i] === "\\"; i--) slashes++;
    if (slashes % 2) continue;
    if (code.some(([a, b]) => start >= a && start < b)) continue;
    const entity = entityOf(m[2]!, origin);
    if (!entity || (entity.kind !== "agent" && entity.kind !== "person"))
      continue;
    const line = text.slice(text.lastIndexOf("\n", start - 1) + 1, start);
    out.push({
      kind: entity.kind,
      id: entity.id,
      label: unescape(m[1]!),
      url: m[2]!,
      start,
      end: start + m[0].length,
      quoted: /^ {0,3}>/.test(line),
    });
  }
  return out;
}

/** A mention link: `[@label](url)`, the label escaped. `label` may come with or without its `@`. */
export function link(
  kind: MentionKind,
  id: string,
  label: string,
  origin?: string,
) {
  const url = kind === "agent" ? agentUrl(id, origin) : personUrl(id, origin);
  return `[${escape(label.startsWith("@") ? label : `@${label}`)}](${url})`;
}

/** `text` with each plain `@tag` that `resolve` knows written as a link (PR 2 writes it; PR 1 only tests it). Links
 *  already there and code stay as they are, so linkify(linkify(x)) === linkify(x). */
export function linkify(
  text: string,
  resolve: (
    tag: string,
  ) => { kind: MentionKind; id: string; label?: string } | null,
  origin?: string,
) {
  const links = mentionLinks(text, origin);
  let out = "",
    at = 0;
  for (const t of parseRefs(text)) {
    if (links.some((l) => t.start >= l.start && t.start < l.end)) continue;
    const hit = resolve(t.raw);
    if (!hit) continue;
    out +=
      text.slice(at, t.start) +
      link(hit.kind, hit.id, hit.label ?? t.raw, origin);
    at = t.end;
  }
  return out + text.slice(at);
}
