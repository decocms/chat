// A moment in a message's text (time token): `[2026-11-25 17:30 UTC](https://chat.decocms.com/time/<epoch ms>)`. The
// instant is stored, never a formatted local time: the web draws it in the viewer's own time zone (no zone name), and
// every plain reader (flatText) gets the short UTC form. The label is that UTC form too, so a reader that does not
// know the token (a native app, a mail client) still shows an exact time.
import { codeRanges } from "../refs/parse";
import { APP_ORIGINS } from "./urls";

/** `2026-11-25 17:30 UTC`: the plain reading of a moment. */
export function utcLabel(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

const base = (origin?: string) =>
  (origin ?? APP_ORIGINS[0]!).replace(/\/+$/, "");

/** The token for `ms` (a finite epoch in ms). */
export function timeLink(ms: number, origin?: string): string {
  const at = Math.round(ms);
  return `[${utcLabel(at)}](${base(origin)}/time/${at})`;
}

/** The epoch of a time link's URL (`…/time/<ms>` on an http(s) origin), or null. */
export function timeOf(href: string): number | null {
  const m = /^https?:\/\/[^/\s]+\/time\/(\d{1,15})\/?$/.exec(href);
  if (!m) return null;
  const ms = Number(m[1]);
  return Number.isSafeInteger(ms) ? ms : null;
}

/** One time token in a text: `start`/`end` span the whole link. */
export type TimeLink = { ms: number; start: number; end: number };
const LINK = /\[([^\]\n]{1,40})\]\((https?:\/\/[^\s)]+\/time\/\d{1,15}\/?)\)/g;

/** The time tokens in `text`, in order: not in code, not escaped, not an image. */
export function timeLinks(text: string): TimeLink[] {
  const out: TimeLink[] = [];
  if (!text.includes("/time/")) return out;
  const code = /`|~~~/.test(text) ? codeRanges(text) : [];
  for (const m of text.matchAll(LINK)) {
    const start = m.index;
    if (text[start - 1] === "!" || text[start - 1] === "\\") continue;
    if (code.some(([a, b]) => start >= a && start < b)) continue;
    const ms = timeOf(m[2]!);
    if (ms !== null) out.push({ ms, start, end: start + m[0].length });
  }
  return out;
}
