// Custom emoji of a company (Slack's custom emoji, by company domain: src/customEmoji.ts keeps them). A reaction with
// one is the key `:<company domain>/<name>:`, so a room with people of two companies draws each one, and two companies
// can each have a `:hugo:`. Its picture is at a fixed URL: a client draws any key without a list.
import { EMOJI } from "./emoji";

/** A name: lowercase letters, digits, `_`, `+` and `-`, like Slack's. */
export const CUSTOM_EMOJI_NAME = /^[a-z0-9_+-]{1,32}$/;
const KEY = /^:([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/([a-z0-9_+-]{1,32}):$/;

/** Why a name is refused, or null. A name of a standard emoji (`:fire:`) stays that emoji. */
export function customEmojiNameProblem(name: string): string | null {
  if (!CUSTOM_EMOJI_NAME.test(name))
    return "Use 1 to 32 lowercase letters, digits, _, + or -.";
  if (Object.hasOwn(EMOJI, name))
    return `:${name}: is already a standard emoji.`;
  return null;
}

export const customEmojiKey = (org: string, name: string) => `:${org}/${name}:`;

/** The company and the name of a custom emoji key, or null for any other text (a standard emoji). */
export function parseCustomEmoji(
  key: string,
): { org: string; name: string } | null {
  // A domain has at most 253 characters: a longer key is not one (a reaction stays small).
  const m = key.length <= 3 + 253 + 32 ? KEY.exec(key) : null;
  return m ? { org: m[1]!, name: m[2]! } : null;
}

/** The picture of a custom emoji (any signed-in person: src/index.ts). */
export const customEmojiUrl = (org: string, name: string) =>
  `/api/emoji/${org}/${name}`;

/** How a reaction is named in text (a label, a tooltip): `:hugo:` for a custom one, else the emoji itself. */
export const reactionLabel = (key: string) => {
  const custom = parseCustomEmoji(key);
  return custom ? `:${custom.name}:` : key;
};
