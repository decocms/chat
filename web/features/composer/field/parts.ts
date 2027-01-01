import type { FieldToken } from "../fieldTokens";
import { mentionSegments } from "../model";

export type Part =
  | { kind: "text"; text: string }
  | { kind: "mention"; text: string }
  | { kind: "chip"; text: string; token: FieldToken };
/** The field's text in parts, as the mirror draws them: plain, a typed mention, a link's chip. */
export function fieldParts(
  view: Readonly<{ text: string; tokens: readonly FieldToken[] }>,
  mention: (handle: string) => boolean,
) {
  const out: Part[] = [];
  const plain = (text: string) => {
    if (!text) return;
    for (const segment of mentionSegments(text, mention))
      out.push({
        kind: segment.mention ? "mention" : "text",
        text: segment.text,
      });
  };
  let at = 0;
  for (const token of view.tokens) {
    plain(view.text.slice(at, token.from));
    out.push({ kind: "chip", text: token.text, token });
    at = token.to;
  }
  plain(view.text.slice(at));
  return out;
}
/** Visible rows, up to 6. Counts at most 6 line breaks, so a long text costs nothing per keystroke (the field sizes
 *  itself to the content). */
export function textRows(value: string) {
  let count = 1;
  for (let at = value.indexOf("\n"); at !== -1 && count < 6; count++)
    at = value.indexOf("\n", at + 1);
  return count;
}
/** The chips that a field has shown, by their text: the link of each one. */
export type KnownChips = ReadonlyMap<string, string>;
export const NO_CHIPS: KnownChips = new Map();
export function learnChips(
  known: KnownChips,
  tokens: readonly FieldToken[],
): KnownChips {
  const fresh = tokens.filter((token) => !known.has(token.text));
  if (!fresh.length) return known;
  // Two with the same text: the first one, as it was known first.
  return new Map([
    ...known,
    ...fresh.reverse().map((token) => [token.text, token.url] as const),
  ]);
}
