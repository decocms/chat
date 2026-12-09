import type { DocumentPane } from "../documents/types";

/** Whether a key press is the right panel's toggle: ⌥⌘B on a Mac, Ctrl+Alt+B elsewhere. */
export function isPanelToggleKey(event: KeyboardEvent, mac: boolean) {
  return (
    event.code === "KeyB" &&
    event.altKey &&
    !event.shiftKey &&
    (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
  );
}

/** The panes a desktop room's top bar offers, in its order (DocumentToolbar). */
const roomPanes = [
  "doc",
  "files",
  "apps",
  "decisions",
  "reminders",
  "people",
] as const satisfies readonly DocumentPane[];

/**
 * A phone room's panes, the same panes in the same order as the desktop
 * (Gimenes #4076, #4088). A DM has no doc or team (people and their agents).
 * A group conversation (`"group"`) has a DM's layout but keeps its team (Equipe).
 */
export function phonePanes(dm: boolean | "group"): readonly DocumentPane[] {
  return dm
    ? roomPanes.filter(
        (pane) => pane !== "doc" && (dm === "group" || pane !== "people"),
      )
    : roomPanes;
}

/**
 * The phone top bar's ⋮ (B, Gimenes #6052, #6117): every pane of the room, Apps too (the agents are in Equipe). There is no strip under
 * the bar and no tab row in the drawer.
 */
export function phoneMenuPanes(dm: boolean | "group"): readonly DocumentPane[] {
  return phonePanes(dm);
}
