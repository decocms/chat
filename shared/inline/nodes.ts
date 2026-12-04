// A rendered link to a chip descriptor (mentions-as-links plan, §2): the renderer (web/features/rich-text/project.ts)
// and the composer ask here whether a link is an agent or person chip. The chip's words always come from the roster
// (the current name of a known id); the link's label is only the fallback for a reader that does not know the id.
import { entityOf } from "./urls";
import type { MentionKind } from "./mention";

export type ChipOf = {
  kind: MentionKind;
  id: string;
  /** The link's label (`@x`), for when the id is unknown. Never shown as a chip's label for a known id. */
  fallbackLabel: string;
  /** A `@` label: a mention (it can notify); else an ordinary entity link (a chip that notifies no one). */
  mention: boolean;
};

/** The chip a link draws, or null (not an agent or person link). */
export function chipOf(
  href: string,
  label: string,
  origin?: string,
): ChipOf | null {
  const e = entityOf(href, origin);
  if (!e || (e.kind !== "agent" && e.kind !== "person")) return null;
  return {
    kind: e.kind,
    id: e.id,
    fallbackLabel: label,
    mention: label.startsWith("@"),
  };
}
