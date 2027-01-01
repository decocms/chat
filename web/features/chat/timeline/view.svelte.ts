import type { ChatProps } from "../../../app/chatTypes";
import { composerAsks } from "../../composer/asks";
import type { OutboxItem } from "../../composer/outbox";
import type { ForwardSelection } from "../../forward/selection";
import { createForwarding } from "./forwarding.svelte";
import { createChatPresence } from "./presence.svelte";
import { createProductionCard } from "./production.svelte";
import { createChatRows } from "./rows.svelte";
import { timeChat } from "./rum.svelte";
import { createThreadUndo } from "./undo.svelte";

export type ChatView = ReturnType<typeof createChatView>;
/** A thread's conversation: its rows, what is under each one, and the cards around them. It lives across a switch of
 *  room or thread. */
export function createChatView(
  props: () => ChatProps,
  stores: {
    unsent: () => readonly OutboxItem[];
    selection: () => ForwardSelection | null;
    picking: () => boolean;
    started: () => { id: string; at: number } | null;
  },
) {
  const rows = createChatRows(props, stores.unsent);
  timeChat(props, rows);
  const forwarding = createForwarding(props, rows, stores);
  const presence = createChatPresence(props, rows);
  return {
    rows,
    forwarding,
    presence,
    production: createProductionCard(props),
    undo: createThreadUndo(props, stores.started),
    /** Your unsent messages: to try again, or to discard. */
    get outbox() {
      return props().outbox;
    },
    /** The thread, when it is done. */
    get done() {
      const { room, thread } = props();
      const epic = room.epics.find((one) => one.id === thread);
      return epic?.done ? epic : null;
    },
    /** Nobody wrote, no agent works, and no question waits in the composer. */
    get empty() {
      const { room, thread, list } = props();
      return (
        !rows.all.length &&
        !presence.working &&
        !list.length &&
        !composerAsks(room, thread).length
      );
    },
  };
}
