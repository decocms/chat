import { writable } from "svelte/store";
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

/** The last choice, for this tab's session: the next Markdown file opens the same way. */
export const sourceMode = writable<SourceMode>(saved());

sourceMode.subscribe((mode) => {
  try {
    sessionStorage.setItem(KEY, mode);
  } catch {
    /* Storage off (private mode): the choice lasts until reload. */
  }
});
