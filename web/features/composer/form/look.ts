import {
  COMPOSER_COVERS,
  COMPOSER_DOCKED,
  COMPOSER_FRAME,
  COMPOSER_OPEN,
  COMPOSER_REST,
} from "../shape";
import type { ComposerProps } from "../types";

const COLUMN = "flex shrink-0 flex-col gap-2 font-sans text-sm text-foreground";
/** The form's box: in the room, or in the phone's bar (`rest`), open or at rest. */
export function formClass({
  hidden,
  rest,
  suggestions,
}: Pick<ComposerProps, "hidden" | "rest" | "suggestions">) {
  if (hidden) return "hidden";
  return [
    // "panel": not positioned, so the suggestions hang from the host's box (Nova thread's dialog), not this one.
    suggestions !== "panel" && "relative",
    COLUMN,
    ...(rest
      ? rest.on
        ? [COMPOSER_REST]
        : [rest.docked ? COMPOSER_DOCKED : COMPOSER_OPEN, COMPOSER_COVERS]
      : ["bg-background", COMPOSER_FRAME, COMPOSER_COVERS]),
  ];
}
