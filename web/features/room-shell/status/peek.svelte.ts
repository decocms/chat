import type { ChatProps } from "../../../app/chatTypes";
import { threadWorkers } from "../../chat/model";
import {
  failedLine,
  lastSince,
  replyLine,
  sentLine,
  workingLine,
} from "./peekLine";

type Given = {
  readonly room: ChatProps["room"];
  readonly thread: string;
  readonly list: ChatProps["list"];
  readonly me: string;
};
/** What came back while a pane hides the chat. */
export class FocusPeek {
  #given: Given;
  #since = Date.now();
  #now = $state(Date.now());
  /** Your own message: a 4s receipt, then the line goes (an agent or a reply brings it back). */
  #seenSent = $state<number | null>(null);
  #reply = $derived.by(() => lastSince(this.#given.list, this.#since));
  #workers = $derived.by(() =>
    threadWorkers(this.#given.room, this.#given.thread, this.#now),
  );
  constructor(given: Given) {
    this.#given = given;
    $effect(() => {
      const timer = setInterval(() => (this.#now = Date.now()), 15_000);
      return () => clearInterval(timer);
    });
    $effect(() => {
      const id = this.#reply && this.#mine ? this.#reply.id : null;
      if (id === null) return;
      const timer = setTimeout(() => (this.#seenSent = id), 4000);
      return () => clearTimeout(timer);
    });
  }
  /** Your agents write with your email: theirs is a reply, not your message. */
  get #mine() {
    const reply = this.#reply;
    return reply?.author === this.#given.me && reply.kind !== "agent";
  }
  line(
    failed: Parameters<typeof failedLine>[0] | undefined,
    vb: Parameters<typeof failedLine>[1],
  ) {
    if (failed) return failedLine(failed, vb);
    const reply = this.#reply,
      working = this.#workers.length > 0;
    if (reply && !this.#mine) return replyLine(reply, working, vb);
    if (reply && this.#seenSent !== reply.id) return sentLine(reply, vb);
    return working ? workingLine(this.#workers, vb) : null;
  }
}
