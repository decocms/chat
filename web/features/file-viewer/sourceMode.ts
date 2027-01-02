import { createCell, type Reading } from "../../lib/cell.svelte";
import type { ViewerKind } from "./model";

/** How a Markdown file shows: formatted or its source. */
export type SourceMode = "rendered" | "code";

const KEY = "deco-chat:file-source-mode";

/** Only Markdown has two views. HTML always opens drawn in its sandboxed frame; other files keep their one view. */
export const hasSourceView = (kind: ViewerKind | undefined) =>
  kind === "markdown";

function saved(): SourceMode {
  try {
    return sessionStorage.getItem(KEY) === "code" ? "code" : "rendered";
  } catch {
    return "rendered";
  }
}

const mode = createCell<SourceMode>(saved());
/** The last choice, for this tab's session: the next Markdown file opens the same way. */
export const sourceMode: Reading<SourceMode> = mode;

export function chooseSourceMode(next: SourceMode) {
  mode.set(next);
  try {
    sessionStorage.setItem(KEY, next);
  } catch {
    /* Storage off (private mode): the choice lasts until reload. */
  }
}
