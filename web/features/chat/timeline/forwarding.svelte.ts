import type { ChatProps } from "../../../app/chatTypes";
import { askDone } from "../../composer/asks";
import { forwardable } from "../../forward/model";
import {
  clickForward,
  stopForward,
  type ForwardSelection,
} from "../../forward/selection";
import type { ChatRows } from "./rows.svelte";

/** "Encaminhar" (forward): selection mode of this thread, the messages it can pick (oldest first), and the picker. */
export function createForwarding(
  props: () => ChatProps,
  rows: ChatRows,
  stores: {
    selection: () => ForwardSelection | null;
    /** The picker of a destination is open. */
    picking: () => boolean;
  },
) {
  function here() {
    const selection = stores.selection();
    return selection?.room === props().room.id &&
      selection.thread === props().thread
      ? selection
      : null;
  }
  const selection = $derived.by(here);
  // A compact line of your Claude's question (AskLine) is not a message to forward.
  const pickableNow = () =>
    rows.all.filter(
      (row) =>
        !row.outgoing &&
        forwardable(row) &&
        !askDone(props().room, row, rows.replies),
    );
  const pickable = $derived.by(pickableNow);
  const pickedNow = () =>
    selection?.ids.flatMap((id) => {
      const message =
        pickable.find((item) => item.id === id) ?? selection.messages[id];
      return message ? [message] : [];
    }) ?? [];
  const picked = $derived.by(pickedNow);
  // Another room or thread (or a room without forward) ends selection mode.
  $effect(() => {
    if (stores.selection() && (!selection || !props().actions.forward))
      stopForward();
  });
  $effect(() => () => {
    if (stores.selection()?.room === props().room.id) stopForward();
  });
  return {
    get picked() {
      return picked;
    },
    get ranged() {
      return selection?.ranged ?? false;
    },
    /** Where a message can go, while you select messages or select the destination. */
    get port() {
      return selection || stores.picking()
        ? props().actions.forward
        : undefined;
    },
    pick: (id: number, shift: boolean) => clickForward(pickable, id, shift),
    /** Esc leaves selection mode; while the picker is open, Esc is the picker's. */
    leave(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        !selection ||
        stores.picking()
      )
        return;
      event.preventDefault();
      stopForward();
    },
  };
}
