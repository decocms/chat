import type { CallStageProps } from "../CallStage.svelte";
import { meetLink, meetMessage } from "../meet";

/** The Google Meet link that goes to the room when the month's screen sharing is spent. */
export function createMeetLink(
  props: () => Pick<CallStageProps, "room" | "send" | "call" | "t">,
) {
  let typed = $state.raw("");
  const link = $derived(meetLink(typed));
  return {
    get typed() {
      return typed;
    },
    set typed(value: string) {
      typed = value;
    },
    /** What was typed is a Meet link. */
    get ready() {
      return !!link;
    },
    send() {
      if (!link) return;
      const { room, send, call, t } = props();
      if (
        send({ t: "msg", thread: "main", text: meetMessage(room, link, t) })
      ) {
        typed = "";
        call.dismissLimit();
      }
    },
  };
}
export type MeetLink = ReturnType<typeof createMeetLink>;
