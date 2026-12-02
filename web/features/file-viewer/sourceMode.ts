import { writable } from "svelte/store";
import type { ViewerKind } from "./model";

/** How an HTML or Markdown file shows: drawn (the page, the formatted text) or its source. */
export type SourceMode = "rendered" | "code";

const KEY = "deco-chat:file-source-mode";

/** Only HTML and Markdown have two views. Other files keep their one view and get no toggle. */
export const hasSourceView = (kind: ViewerKind | undefined) =>
  kind === "html" || kind === "markdown";

function saved(): SourceMode {
  try {
    return sessionStorage.getItem(KEY) === "code" ? "code" : "rendered";
  } catch {
    return "rendered";
  }
}

/** The last choice, for this tab's session: the next HTML or Markdown file opens the same way. */
export const sourceMode = writable<SourceMode>(saved());

sourceMode.subscribe((mode) => {
  try {
    sessionStorage.setItem(KEY, mode);
  } catch {
    /* Storage off (private mode): the choice lasts until reload. */
  }
});
