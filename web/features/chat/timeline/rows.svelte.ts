import { SvelteSet } from "svelte/reactivity";
import type { ChatProps } from "../../../app/chatTypes";
import { replyIndex } from "../../chat-interactive/eligibility";
import type { OutboxItem } from "../../composer/outbox";
import { createArrivals, createChipArrivals, motionAllowed } from "../arrivals";
import { liveMessageApps } from "../messageApps";
import { optimisticReactions } from "../optimisticReactions";
import { kept } from "./kept";
import { answeredRows, arrivalRows, threadRows, unreadRow } from "./rows";

export type ChatRows = ReturnType<typeof createChatRows>;
/** The rows of the thread, and which of them pop in. */
export function createChatRows(
  props: () => ChatProps,
  unsent: () => readonly OutboxItem[],
) {
  const room = () => props().room;
  // The replies of the room by the message they answer: read once per change, not once per row (each row's askDone).
  // The messages apart from the room: most events (who types, who read) leave them as they are.
  const messages = $derived.by(() => room().messages);
  const repliesNow = () => replyIndex(messages);
  const replies = $derived.by(repliesNow);
  const rowsNow = () => threadRows(room(), props().list, replies, unsent());
  const rows = $derived.by(kept(rowsNow));
  $effect(() => {
    optimisticReactions.sync(room().id, props().list, room().me);
  });
  const answeredNow = () => answeredRows(room(), props().list, unsent());
  const answered = $derived.by(answeredNow);
  const unreadNow = () => unreadRow(rows, props().unread);
  const unreadAt = $derived.by(unreadNow);
  // The newest apps of the thread open by themselves; older ones wait for "Carregar app" (no burst of frames).
  const liveAppsNow = () =>
    props().actions.apps ? liveMessageApps(rows) : undefined;
  const liveApps = $derived.by(liveAppsNow);

  // The rows that pop in: appended after the first draw of this room and thread (arrivals.ts). `settled`: their
  // motion ended, so the row is a plain row again (no clip).
  const arrivals = createArrivals(),
    chipArrivals = createChipArrivals(),
    settled = new SvelteSet<string | number>();
  // Rows and chips in one derived: each row's class reads it, so it runs on every change (a lazy one first ran at the
  // first reaction, and that reaction was then already "known").
  function arrivedNow() {
    const { thread, live = true } = props();
    const key = `${room().id}:${thread}`;
    return {
      rows: arrivals.see(key, arrivalRows(rows, room().me), {
        motion: motionAllowed(),
        live,
      }),
      chips: chipArrivals.see(key, rows, { live }),
    };
  }
  const arrived = $derived.by(arrivedNow);

  return {
    get all() {
      return rows;
    },
    get replies() {
      return replies;
    },
    get answered() {
      return answered;
    },
    /** The row under the line of unread messages, or -1. */
    get unreadAt() {
      return unreadAt;
    },
    get liveApps() {
      return liveApps;
    },
    get chips() {
      return arrived.chips;
    },
    arriving: (key: string | number) =>
      arrived.rows.has(key) && !settled.has(key),
    /** The motion of the row ended. */
    settle: (key: string | number) => void settled.add(key),
  };
}
