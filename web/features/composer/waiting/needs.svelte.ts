import { untrack } from "svelte";
import type { ScheduleHere } from "../../schedule/here.svelte";
import { ownStopped, stoppedAgents, stoppedWait } from "../../chat/stopped";
import { firstDone, reviewJumps, type DoneWait } from "../../waits/doneAction";
import { reviewRow, stoppedRow, waitRow, type SlotNeedView } from "../slotRows";
import type { ComposerProps } from "../types";
import type { OpenAsks } from "./asks.svelte";
import type { WaitsDone } from "./done.svelte";
import type { AskReplies } from "./reply.svelte";
import { answeringRow, asksRow } from "./rows";
import type { ComposerThread } from "./thread.svelte";

const NO_WAITS: NonNullable<ComposerProps["waits"]> = [];
type Parts = {
  asks: OpenAsks;
  replies: AskReplies;
  done: WaitsDone;
  schedule: ScheduleHere;
};
/** What waits for you in this thread, for the composer's slot: your Claude's questions, your agent that stopped, a
 *  message for you, a review, and your scheduled messages. */
export class ComposerNeeds {
  #here: ComposerThread;
  #asks: OpenAsks;
  #replies: AskReplies;
  #done: WaitsDone;
  #schedule: ScheduleHere;
  /** The review that the next press of "Ver" goes to. */
  #jumpAt = $state(0);
  /** The thread's other waits on you (waits/doneAction.ts). A delivered thread no longer asks to be marked done here: an
   *  open thread of yours (e) is in the Inbox's "Pra fazer" only (Gimenes, 04/12, D2). */
  #waits = $derived.by(() => {
    const { hidden, waits } = this.#here.props;
    return hidden ? NO_WAITS : (waits ?? NO_WAITS);
  });
  /** "Pedido de ok" (Pamela, deco.chat thread 3bf05c29): a task of yours in review is no card. "Ver" goes to the agent's
   *  message that asks for the ok, lit, as a #m link does; with several, each press goes to the next one, the oldest
   *  first. You answer there, in the conversation, and the room takes the task out of review. */
  #jumps = $derived.by(() => reviewJumps(this.#waits));
  #jumpKey = $derived.by(() => this.#jumps.map((jump) => jump.msg).join(","));
  #ask = $derived.by(() => this.#askRow());
  #stopped = $derived.by(() => this.#stoppedRows());
  list = $derived.by(() =>
    [
      this.#ask,
      ...this.#stopped,
      this.#messageRow(),
      this.#reviewRow(),
      this.#schedule.need,
    ].filter((row) => row !== null),
  );
  /** The phone's bar says "Esperando você" while a row here waits for you, never longer. Your own message that waits for
   *  its time does not. */
  #waitsForYou = $derived.by(
    () => this.list.length > (this.#schedule.need ? 1 : 0),
  );
  constructor(here: ComposerThread, { asks, replies, done, schedule }: Parts) {
    this.#here = here;
    this.#schedule = schedule;
    this.#asks = asks;
    this.#replies = replies;
    this.#done = done;
    $effect(() => {
      void this.#jumpKey;
      this.#jumpAt = 0;
    });
    const say = (waits: boolean) => here.props.rest?.onwaiting?.(waits);
    $effect(() => {
      const waits = this.#waitsForYou;
      untrack(() => say(waits));
    });
    $effect(() => () => say(false));
  }
  #askRow() {
    const { list, answering } = this.#asks,
      { t } = this.#here.props.vb;
    return answering
      ? answeringRow(answering, list, t, () => this.#here.entry.clearReply())
      : asksRow(
          list,
          t,
          this.#replies.sending,
          () => void this.#replies.dismiss(list.map((ask) => ask.id)),
        );
  }
  /** An agent of yours that stopped (chat/stopped.ts): "Tentar de novo" opens it again. ✓ Feito resolves its wait (b),
   *  which takes the notice from the room too: the way out for an agent opened by hand. Its question may be in another
   *  thread: "Responder" goes there. */
  #stoppedRows(): SlotNeedView[] {
    const { props, now } = this.#here,
      { room, thread } = props;
    if (props.hidden) return [];
    const wait = this.#waits.find((one) => one.ref.startsWith("b"));
    return wait && !this.#roomHasStopped(now)
      ? [this.#earlyRow(wait)]
      : ownStopped(room, thread, now).flatMap(
          (stopped) => this.#stoppedRow(stopped) ?? [],
        );
  }
  #roomHasStopped(now: number) {
    const { room } = this.#here.props;
    return [...stoppedAgents(room, now).values()].some(
      (at) => at.ask || at.ack?.email === room.me,
    );
  }
  /** The wait can come before the room's ack: the picture of the thread (RoomSkeleton) has only the wait. */
  #earlyRow(wait: DoneWait): SlotNeedView {
    const { t } = this.#here.props.vb;
    return {
      ...stoppedRow(t, {
        note: wait.text,
        done: () => this.#done.finish(wait),
      }),
      id: wait.ref,
      kind: "stuck",
    };
  }
  #stoppedRow({
    ack,
    ask,
  }: ReturnType<typeof ownStopped>[number]): SlotNeedView | null {
    const { props } = this.#here;
    const key = `stopped:${ack.agent_id ?? ack.name ?? ack.who}:${ack.ts}`;
    if (this.#done.has(key)) return null;
    const { machine, retry } = props.stoppedAgent?.(ack) ?? {},
      own = stoppedWait(this.#waits, ack);
    return {
      ...stoppedRow(props.vb.t, {
        agent: ack.name || ack.who,
        machine,
        note: ack.note,
        ...(ask
          ? { answer: () => props.navigate(ask.id, ask.thread) }
          : { retry, done: own && (() => this.#done.finish(own, key)) }),
      }),
      id: key,
      kind: "stuck",
    };
  }
  #messageRow(): SlotNeedView | null {
    const { vb } = this.#here.props,
      message = firstDone(this.#waits, ["m"]);
    if (!message) return null;
    return {
      ...waitRow(
        message,
        vb.t,
        message.author_name || vb.name(message.author),
        () => this.#reply(message),
        () => this.#done.finish(message),
      ),
      id: message.ref,
      kind: "message",
    };
  }
  /** Responder: a reply to the message that waits, else a message in the thread; sending it resolves the wait. */
  #reply(wait: DoneWait) {
    const id = Number(wait.ref.slice(1)),
      { room } = this.#here.props;
    void this.#here.type(
      room.messages.find((item) => item.id === id && !item.deleted),
    );
  }
  #reviewRow(): SlotNeedView | null {
    if (!this.#jumps.length) return null;
    const { t } = this.#here.props.vb;
    return {
      ...reviewRow(this.#jumps, this.#jumpAt, t, this.#jump),
      id: "review",
      kind: "review",
    };
  }
  #jump = () => {
    const next = this.#jumps[this.#jumpAt % this.#jumps.length];
    if (!next) return;
    this.#jumpAt = (this.#jumpAt + 1) % this.#jumps.length;
    this.#here.props.navigate(next.msg);
  };
}
