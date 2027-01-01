import type { Message } from "../../../../shared/room";
import { askMarkKey, askMarks } from "../askMarks";
import { composerAsks } from "../asks";
import type { OutboxItem } from "../outbox";
import type { ComposerThread } from "./thread.svelte";

type Given = {
  readonly unsent: readonly OutboxItem[];
  /** The message that the draft replies to. */
  readonly replyId: number | null | undefined;
};
/** The questions of your Claude that wait for you in this thread. */
export class OpenAsks {
  #here: ComposerThread;
  #given: Given;
  /** Those that the room took an answer for. */
  #settled = $state.raw<readonly number[]>([]);
  /** A typed answer that is on its way (or failed, in the thread as "Não enviada") also takes its question away;
   *  "Apagar" on it brings the question back. */
  waiting: readonly Message[] = $derived.by(() => {
    const { props, now } = this.#here;
    return composerAsks(props.room, props.thread, now).filter(
      (ask) =>
        !this.#settled.includes(ask.id) &&
        !this.#given.unsent.some((item) => item.replyId === ask.id),
    );
  });
  list = $derived.by(() => (this.#here.props.hidden ? [] : this.waiting));
  /** The question that the field answers now: the draft replies to it. Its answer is private (src/privateAsk.ts), so
   *  the composer sends no typing.start for it. */
  answering = $derived.by(() =>
    this.list.find((ask) => ask.id === this.#given.replyId),
  );
  #known: { scope: string; ids: readonly number[] } = { scope: "", ids: [] };
  constructor(here: ComposerThread, given: Given) {
    this.#here = here;
    this.#given = given;
    // A question answered elsewhere (the terminal, the user center) takes your marks with it.
    $effect(() => {
      const { scope } = here,
        ids = this.waiting.map((ask) => ask.id);
      if (this.#known.scope === scope)
        this.#unmark(this.#known.ids.filter((id) => !ids.includes(id)));
      this.#known = { scope, ids };
    });
  }
  #unmark(ids: readonly number[]) {
    const { room } = this.#here.props;
    for (const id of ids) askMarks.clear(askMarkKey(room.me, room.id, id));
  }
  /** Those of `ids` that still wait. */
  still(ids: readonly number[]) {
    return ids.filter((id) => this.waiting.some((ask) => ask.id === id));
  }
  /** The room took them: they leave now, and its update confirms it. */
  settle(ids: readonly number[]) {
    if (!ids.length) return;
    this.#unmark(ids);
    this.#settled = [...this.#settled, ...ids];
  }
}
