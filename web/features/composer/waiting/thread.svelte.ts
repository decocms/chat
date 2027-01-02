import { tick } from "svelte";
import type { Message } from "../../../../shared/room";
import type { ComposerEntry } from "../drafts";
import type { ComposerProps } from "../types";

/** The thread that the composer is of, its draft and its field. */
export class ComposerThread {
  props: ComposerProps;
  /** The person, the room and the thread, as one value. */
  scope = $derived.by(() => {
    const { room, thread } = this.props;
    return `${room.me}:${room.id}:${thread}`;
  });
  entry: ComposerEntry = $derived.by(() => {
    const { drafts, room, thread } = this.props;
    return drafts.entry({ account: room.me, roomId: room.id, thread });
  });
  /** A question older than ASK_LIFE_MS leaves by itself (asks.ts composerAsks): `now` moves on. */
  now = $state(Date.now());
  constructor(props: ComposerProps) {
    this.props = props;
    $effect(() => {
      const timer = setInterval(() => (this.now = Date.now()), 30_000);
      return () => clearInterval(timer);
    });
  }
  /** The field takes the turn: a reply to this message, else a message in the thread. */
  async type(message: Message | undefined, prefill?: string) {
    const into = this.entry;
    if (message) into.reply(message, prefill);
    await tick();
    into.focus();
  }
  /** The focus goes to the field, unless the composer rests, or is the one of a phone's conversation: what you answered
   *  there does not open the keyboard. */
  toField = () => {
    const { rest } = this.props;
    if (!rest?.on && !rest?.docked) this.entry.focus();
  };
}
