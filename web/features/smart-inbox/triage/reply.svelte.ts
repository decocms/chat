import { tick, untrack } from "svelte";
import type { ChatBridge } from "../../../app/chatTypes";
import type { ComposerEntry } from "../../composer/drafts";
import type { OutboxItem } from "../../composer/outbox";
import type { BriefRow } from "../brief";
import type { BriefTriage } from "../day/triage.svelte";
import {
  retryReply,
  sentReplies,
  triageDrafts,
  triageRequest,
  type TriageRoom,
} from "../triageReply";
import { bridgeOf } from "./thread";

/** What the reply reads of the triage on screen (screen.svelte.ts). */
type OnScreen = {
  readonly triage: BriefTriage;
  readonly vb: ChatBridge;
  readonly row: BriefRow | null;
  readonly root: HTMLElement | null;
};

/** The composer's commands: a message to this thread tells the triage (its stamp, then on). */
const requestOf = (
  room: TriageRoom,
  row: BriefRow,
  { actions }: BriefTriage,
  sent: () => void,
) =>
  triageRequest(room.run, row.thread, {
    start() {
      sent();
      actions.replying(row.key);
    },
    sent: (ok) => actions.replied(row.key, ok),
  });

/** R opens the reply, the chips fill it, Enter sends and goes on, Esc cancels. The field is the room's composer
 *  (ComposerForm) bound to the item's room and thread (triageReply.ts): its @ list, its mention links and its optimistic
 *  send (composer/outbox.ts) are the room's. */
export class TriageReply {
  on = $state(false);
  /** Around the composer. */
  host = $state.raw<HTMLElement | null>(null);
  /** Your messages to this thread that its copy does not have yet. */
  outbox = $state.raw<readonly OutboxItem[]>([]);
  /** The client_ids of the replies sent while the triage is open: each keeps the line under it (hasReplyLine). */
  sent = $state.raw<readonly string[]>([]);
  /** The composer's draft of this thread. */
  #entry: ComposerEntry | null = null;
  #screen: OnScreen;
  /** The item's room: undefined while it is read, null when it could not be. */
  room = $derived.by(() => {
    const { row, triage } = this.#screen;
    return row ? triage.reads.rooms[row.book] : undefined;
  });
  request = $derived.by(() => {
    const { row, triage } = this.#screen;
    return row && this.room
      ? requestOf(this.room, row, triage, () => this.#left())
      : null;
  });
  /** The composer's bridge: the Inbox's, with the room's names for its @ list. */
  vb = $derived.by(() =>
    this.room ? bridgeOf(this.#screen.vb, this.room.room.names ?? {}) : null,
  );
  constructor(screen: OnScreen) {
    this.#screen = screen;
    $effect(() => this.#listen());
    // The thread read again after a reply has its copy (same client_id): the sending row goes, the copy takes its place.
    $effect(() => {
      const { row, triage } = screen;
      const got = row ? triage.reads.threads[row.key] : undefined,
        room = this.room?.room,
        pending = this.outbox.length;
      if (!got || !room || !pending || !this.#entry) return;
      this.#entry.observeEcho({
        ...room,
        messages: [...room.messages, ...got.messages],
      });
    });
    // A reply that did not go grows its row with "Não enviada": it stays in sight, with "Tentar de novo".
    $effect(() => {
      if (this.outbox.at(-1)?.status === "failed")
        untrack(() => void this.#show());
    });
  }
  /** The draft and the messages on their way, of the item on screen. */
  #listen() {
    const { row } = this.#screen;
    if (!row || !this.room) {
      this.#entry = null;
      this.outbox = [];
      return;
    }
    const entry = triageDrafts.entry({
      account: this.room.room.me,
      roomId: row.book,
      thread: row.thread,
    });
    this.#entry = entry;
    const follow = (items: readonly OutboxItem[]) => {
      this.outbox = items;
      this.sent = sentReplies(
        untrack(() => this.sent),
        items,
      );
    };
    follow(entry.outbox.peek());
    return entry.unsent.on(follow);
  }
  /** Your newest unsent row, in sight (a phone's sheet starts at the item's top). */
  async #show() {
    await tick();
    const rows = this.#screen.root?.querySelectorAll(
      "[data-triage-thread] [data-outgoing]",
    );
    [...(rows ?? [])].at(-1)?.scrollIntoView({ block: "nearest" });
  }
  /** Sent: the reply is in the thread now, in sight; the keys are the triage's again. */
  #left() {
    this.on = false;
    this.#screen.root?.focus();
    void this.#show();
  }
  #focus() {
    const box = this.host?.querySelector<HTMLTextAreaElement>(
      "[data-composer] textarea",
    );
    if (!box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
  /** The field has the focus: the reply is open. */
  open = () => {
    this.on = true;
  };
  async start() {
    this.on = true;
    await tick();
    this.#focus();
  }
  #stop() {
    this.on = false;
    this.#entry?.edit("");
    (document.activeElement as HTMLElement | null)?.blur();
    this.#screen.root?.focus();
  }
  /** Esc in the composer (its @ list closes first, there): the reply closes. */
  key = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    this.#stop();
  };
  /** One of the short answers, in the field. */
  fill = (text: string) => {
    this.#entry?.edit(text);
    this.#focus();
  };
  retry = (id: string) => {
    if (this.#entry && this.room && this.request)
      retryReply(this.#entry, this.room, this.request, id);
  };
  discard = (id: string) => this.#entry?.discard(id);
}
