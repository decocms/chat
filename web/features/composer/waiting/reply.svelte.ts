import type { Message } from "../../../../shared/room";
import type { CommandOutcome, RoomCommand } from "../../../../shared/commands";
import { SNACK_COPY } from "../../snackbar/model";
import { snackbar } from "../../snackbar/store";
import type { ApproveRuleKey } from "../asks";
import type { OpenAsks } from "./asks.svelte";
import type { ComposerThread } from "./thread.svelte";

type Answer = { ask: Message; text: string };
type Fold = () => void;
/** Sends what you do with the questions: the answers, a rule, or "Fechar sem responder". One at a time. */
export class AskReplies {
  sending = $state(false);
  #thread: ComposerThread;
  #asks: OpenAsks;
  #active = true;
  /** One client id per question until the room takes its answer: a retry after an unclear failure is the same send. */
  #sendIds: Record<number, string> = {};
  /** The failures of this composer, each with the questions that failed. They go with it, and with their questions. */
  #results: readonly { id: number; ids: readonly number[] }[] = [];
  constructor(thread: ComposerThread, asks: OpenAsks) {
    this.#thread = thread;
    this.#asks = asks;
    $effect(() => {
      void asks.waiting;
      const over = this.#results.filter(({ ids }) => !asks.still(ids).length);
      this.#results = this.#results.filter((result) => !over.includes(result));
      for (const { id } of over) snackbar.dismiss({ id });
    });
    $effect(() => () => {
      this.#active = false;
    });
  }
  /** You left the thread: a "Tentar de novo" of its questions goes. */
  leave() {
    for (const { id } of this.#results) snackbar.dismiss({ id });
    this.#results = [];
    this.sending = false;
  }
  /** Still the thread that this began in. */
  #here() {
    const began = this.#thread.scope;
    return () => this.#active && this.#thread.scope === began;
  }
  #request(command: RoomCommand): Promise<CommandOutcome> {
    return this.#thread.props.request(command).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
  }
  /** "Tentar de novo" is for `ids`, those of them that still wait then, and never for a question that came later. */
  #failed(
    error: string,
    action: string,
    ids: readonly number[],
    retry: (ids: readonly number[]) => void,
  ) {
    if (!this.#asks.still(ids).length) return;
    const id = snackbar.fail(error, action, () => {
      const left = this.#asks.still(ids);
      if (left.length) retry(left);
    });
    this.#results = [
      ...this.#results.filter((result) => result.id !== id),
      { id, ids },
    ];
  }
  #answer({ ask, text }: Answer) {
    return this.#request({
      t: "msg",
      thread: ask.thread,
      text,
      files: [],
      reply_to: ask.id,
      // One answer per question: the room returns the first one if this send repeats.
      client_id: (this.#sendIds[ask.id] ??= crypto.randomUUID()),
      sent_via: "web",
    });
  }
  /** Sends the answers. The first that fails stops it: the card folds, the slot says so with "Tentar de novo", and the
   *  question comes back with its marks. */
  async send(list: readonly Answer[], fold: Fold) {
    if (this.sending || !list.length) return;
    this.#thread.props.onsend?.();
    this.sending = true;
    const here = this.#here(),
      done: number[] = [];
    let error: string | null = null;
    for (const answer of list) {
      const result = await this.#answer(answer);
      if (!here()) return;
      if (!result.ok) {
        error = result.error;
        break;
      }
      done.push(answer.ask.id);
    }
    this.sending = false;
    this.#asks.settle(done);
    if (error === null) return;
    fold();
    const rest = list.slice(done.length);
    this.#failed(
      error,
      SNACK_COPY.answer,
      rest.map(({ ask }) => ask.id),
      (ids) =>
        void this.send(
          rest.filter(({ ask }) => ids.includes(ask.id)),
          fold,
        ),
    );
  }
  /** "Aprovar sempre para <host>": the room keeps the rule (yours, for your agents in this room), then this ask is
   *  approved as with Aprovar. A later ask that the rule matches is approved by the room and never shows. */
  async always(ask: Message, rule: ApproveRuleKey, fold: Fold) {
    if (this.sending) return;
    this.#thread.props.onsend?.();
    this.sending = true;
    const here = this.#here();
    const result = await this.#request({
      t: "approveRule.add",
      tool: rule.tool,
      host: rule.host ?? null,
    });
    if (!here()) return;
    this.sending = false;
    if (result.ok) return void this.send([{ ask, text: "Aprovar" }], fold);
    fold();
    this.#failed(
      result.error,
      "Não deu para criar a regra.",
      [ask.id],
      () => void this.always(ask, rule, fold),
    );
  }
  /** "Fechar sem responder": the room marks every question of the row closed "dismissed" (ask.dismiss), so they do not
   *  come back on reload or on another device. */
  async dismiss(ids: readonly number[]) {
    if (this.sending) return;
    const here = this.#here(),
      done: number[] = [];
    this.sending = true;
    for (const id of ids) {
      const result = await this.#request({ t: "ask.dismiss", id });
      if (!here()) return;
      if (result.ok) done.push(id);
    }
    this.sending = false;
    this.#asks.settle(done);
    if (done.length < ids.length)
      this.#failed(
        "failed",
        "Não deu para fechar.",
        ids.filter((id) => !done.includes(id)),
        (left) => void this.dismiss(left),
      );
  }
}
