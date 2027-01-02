import { tick } from "svelte";
import type { PressWay } from "../side-panel/press";
import type { OpenedRoom } from "./openRoom";

const CARD_ROW = "[data-side-panel-card] [data-room-pane-button]";
const PANEL_TOGGLE = "[data-room-bar] [data-room-panel-toggle]";
const FIELD =
  '[data-room-composer] [contenteditable="true"], [data-room-composer] textarea';

/** After a mouse close the top bar, whose buttons now run under the pointer, takes no hover until the mouse moves, so no
 *  tooltip opens on its own (Gimenes, 2026-12-18). Not after a touch: a tap has no move, so the bar would miss the next
 *  tap. */
function quietBar(root: Element | null) {
  const win = root?.ownerDocument.defaultView;
  if (!root || !win) return;
  root.setAttribute("data-quiet-bar", "");
  // The browser's own hover check after a layout change moves nothing (movement 0); a real move wakes the bar.
  const wake = (event: PointerEvent) => {
    if (!event.movementX && !event.movementY) return;
    root.removeAttribute("data-quiet-bar");
    win.removeEventListener("pointermove", wake, true);
  };
  win.addEventListener("pointermove", wake, true);
}

/** Where the focus goes after a keyboard close: to the bar's ◫ (it opens the panel's list) where the room is too narrow
 *  for the card, else to the composer. `card`: to the card's first row, where the room has the card. */
function focusAfterClose(
  root: Element,
  { current, layout }: OpenedRoom,
  card: boolean,
) {
  const toggle = root.querySelector<HTMLElement>(PANEL_TOGGLE);
  if (toggle?.getClientRects().length) return toggle.focus();
  const composer = () => root.querySelector<HTMLElement>(FIELD)?.focus();
  if (!card) return composer();
  // The card comes back once the column has slid shut (RoomLayoutFrame): wait for its first row, a second at most.
  const until = performance.now() + 1_000;
  const seek = () => {
    if (!current() || layout.read().documentVisible) return;
    const row = root.querySelector<HTMLElement>(CARD_ROW);
    // Drawn before it is shown (`invisible` until the column is gone): only a focus that took ends the wait.
    row?.focus();
    if (row && document.activeElement === row) return;
    if (performance.now() < until) requestAnimationFrame(seek);
    else composer();
  };
  seek();
}

/** The panel's ✕ (or Esc on the launcher). Only a keyboard close moves the focus; a pointer close moves none. `card`: the
 *  last tab's × (its button is gone), whose keyboard close goes to what opens the panel again. */
export function closePanel(
  room: OpenedRoom,
  from: HTMLElement,
  by: PressWay = "keyboard",
  card = false,
) {
  if (!room.current() || !room.layout.read().documentVisible) return;
  const root = from.closest("[data-room-layout]");
  room.layout.toggleDocument();
  if (by === "pointer") return;
  if (by === "mouse") return quietBar(root);
  void tick().then(() => {
    if (room.current() && root) focusAfterClose(root, room, card);
  });
}
