import { untrack } from "svelte";
import { MOBILE_QUERY } from "../../../lib/breakpoints";
import type { ComposerProps } from "../types";
import type { FormField } from "./field.svelte";
import type { FormGate } from "./gate.svelte";

/** The last room and thread a composer mounted for (`me:room:thread`). */
let lastEntered = "";
/** Another field has the focus, or an open dialog. */
function focusIsTaken() {
  const focused = document.activeElement;
  return (
    focused instanceof HTMLElement &&
    (focused.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName) ||
      !!focused.closest("[role=dialog],[role=alertdialog]"))
  );
}
/** When you enter a room, a DM or a thread, the composer takes the focus, so you can type at once. It also mounts again
 *  when a panel (the Inbox) closes in the same thread: then the focus goes back to the button that opened the panel. On
 *  a touch screen a focus opens the keyboard over the messages, and the phone layout hides its tab bar while the
 *  composer has the focus, so there you tap the field yourself. */
export function focusOnEnter(
  { room, thread }: ComposerProps,
  field: FormField,
  gate: FormGate,
) {
  const scope = `${room.me}:${room.id}:${thread}`;
  $effect(() => {
    const entered = scope !== lastEntered;
    lastEntered = scope;
    if (
      !entered ||
      window.matchMedia("(pointer: coarse)").matches ||
      window.matchMedia(MOBILE_QUERY).matches
    )
      return;
    untrack(
      () =>
        void field.chat?.focus(undefined, () => gate.takes && !focusIsTaken()),
    );
  });
}
