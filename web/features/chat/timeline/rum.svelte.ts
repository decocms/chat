import type { ChatProps } from "../../../app/chatTypes";
import { chatData, chatGone, chatRendered, markBoot } from "../../rum/browser";
import type { ChatRows } from "./rows.svelte";

/**
 * Browser RUM: the first messages drawn of the room the page opened on (only the first call counts), and the
 * switches of room and thread until their messages are drawn.
 * The room's own messages, not your unsent ones: an empty thread with a draft is not painted.
 */
export function timeChat(props: () => ChatProps, rows: ChatRows) {
  $effect.pre(() => {
    const { room, thread, list, rum = true } = props();
    if (rum) chatData(room.id, thread, list.length > 0);
  });
  $effect(() => {
    const { room, thread, list, rum = true, live = true } = props();
    const drawn = rows.all.length;
    if (drawn) markBoot("room");
    if (rum) chatRendered(room.id, thread, list.length ? drawn : 0, live);
  });
  $effect(() => () => {
    const { room, thread, rum = true } = props();
    if (rum) chatGone(room.id, thread);
  });
}
