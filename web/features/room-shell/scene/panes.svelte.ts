import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** Loads the code of the pane on screen. `decisions`: the Doc shows its decisions (docDecisionsOpen). */
export function loadPanes(
  { views }: OpenedRoom,
  read: SceneRead,
  doc: { readonly decisions: boolean },
) {
  const shown = $derived.by(() => {
    const { mobile, sheet, presentedSheet, documentVisible } = read.layout;
    return mobile
      ? sheet === "doc" || presentedSheet === "doc"
      : documentVisible;
  });
  $effect(() => {
    if (!shown) return;
    const { pane } = read.layout;
    if (pane === "files") void views.files.ensure();
    if (pane === "view") void views.side.ensure();
    if (pane === "apps") void views.apps.ensure();
    if (pane === "doc" && doc.decisions) void views.decisions.ensure();
    if (pane === "reminders") void views.reminders.ensure();
  });
}
