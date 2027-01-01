import type { Room, Message } from "../../../shared/room";
import type { RoomCommand } from "../../../shared/commands";
import type { RequestRoomCommand } from "../../app/roomConnection";
import {
  answerOf,
  canAnswer,
  canClosePoll,
  choicesOf,
  cardView,
  permissionAsk,
  pollIdentity,
} from "./model";
import { answers, optimisticWaits } from "../waits/optimistic";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { createAction, type Phase } from "../optimistic";
import { snackbar } from "../snackbar/store";
import { logger } from "../../lib/logger";
export type InteractiveState = { phase: Phase; error: string };
export const idleState = (): InteractiveState => ({ phase: "idle", error: "" });
type Operation = {
  kind: "reply" | "vote" | "close";
  option?: number;
  desired?: boolean;
  identity?: string;
};
/** One mounted prompt/poll owns its command and canonical wait. ACKs never synthesize room data. */
export function createInteractiveSession(
  roomId: string,
  messageId: number,
  changed: (state: InteractiveState) => void,
  timer: ClientClock = clientClock,
  kind: "card" | "permission" | "poll" = "card",
) {
  let owner: string | undefined;
  /** "Tentar de novo" under a card's or a permission's buttons: the answer that did not go. */
  let lastAnswer: (() => void) | undefined;
  let active = true,
    room: Room | undefined,
    message: Message | undefined,
    identity: string | undefined,
    operation: Operation | undefined,
    state = idleState();
  const publish = (next: InteractiveState) => {
    state = next;
    changed(next);
  };
  const action = createAction(
    (phase, error) => publish({ phase, error }),
    timer,
  );
  function clear(next = idleState()) {
    operation = undefined;
    action.reset(next.phase, next.error);
  }
  function signature(m: Message) {
    return JSON.stringify([
      m.thread,
      m.author,
      m.kind,
      kind === "card" ? m.card : undefined,
      kind === "permission" ? m.choices : undefined,
      kind === "poll" ? m.poll : undefined,
      kind === "permission" ? m.text : undefined,
    ]);
  }
  let failure: number | undefined;
  function settled(op: Operation) {
    if (!room || !message) return true;
    if (op.kind === "reply")
      return (
        !!answerOf(room, message) ||
        (kind === "permission" && !!choicesOf(message.choices)?.closed)
      );
    const poll = message.poll ? room.polls?.[message.poll] : undefined;
    return (
      !poll ||
      poll.closed ||
      (op.kind === "vote" &&
        !!poll.votes[op.option!]?.includes(room.me) === op.desired)
    );
  }
  function sync(next: Room) {
    if (!active) return;
    if (owner === undefined) owner = next.me;
    if (next.id !== roomId || next.me !== owner) {
      room = undefined;
      message = undefined;
      clear();
      return;
    }
    room = next;
    const target =
      next.messages.find((m) => m.id === messageId) ||
      next.origins?.find((m) => m.id === messageId);
    const key =
      target === message ? identity : target ? signature(target) : undefined;
    if (key !== identity) {
      identity = key;
      message = target;
      clear();
    } else message = target;
    if (operation && operation.kind !== "reply") {
      const poll = target?.poll ? next.polls?.[target.poll] : undefined;
      if (!poll || pollIdentity(poll) !== operation.identity) clear();
    }
    if (operation && settled(operation)) clear();
    if (!target || !next.members.includes(next.me)) clear();
    if (
      state.phase !== "idle" &&
      target &&
      (answerOf(next, target) ||
        (kind === "permission" && choicesOf(target.choices)?.closed) ||
        (kind === "poll" && target.poll && next.polls?.[target.poll]?.closed))
    )
      clear();
  }
  async function run(
    command: RoomCommand,
    op: Operation,
    request: RequestRoomCommand,
    /** "Tentar de novo" of the snackbar after a refusal. */
    again?: () => void,
  ) {
    operation = op;
    // An answer clears what waited on you for this message (its orange, its Inbox row) at once (waits/optimistic.ts).
    const hidden =
      op.kind === "reply"
        ? optimisticWaits.hide(
            (wait) =>
              answers(roomId, messageId, message?.thread)(wait) ||
              (wait.book_id === roomId && wait.ref === `a${messageId}`),
          )
        : undefined;
    const { outcome, own } = await action.run(
      () => request(command),
      () => settled(op),
    );
    hidden?.settle(outcome);
    if (own && outcome === "refused") {
      operation = undefined;
      // An answer that did not go stays under the card's buttons, "Não enviada · Tentar de novo" (ds-aviso v4,
      // AnswerStatus.svelte): the card is on screen. A vote that did not go is the room's snackbar. A poll's close
      // keeps its line in its dialog, which is over the snackbar.
      if (op.kind === "reply" && kind !== "poll" && active) {
        logger.info("interactive answer refused", state.error);
        lastAnswer = again;
      } else if (op.kind !== "close" && active) {
        logger.warn("interactive answer refused", state.error);
        failure = snackbar.fail(
          state.error,
          op.kind === "reply"
            ? "Resposta não enviada."
            : "Não deu para registrar o voto.",
          again,
        );
        clear();
      }
    }
  }
  const api = {
    sync,
    reply(value: string, request: RequestRoomCommand): Promise<void> {
      if (
        !active ||
        !room ||
        !message ||
        operation ||
        state.phase === "unconfirmed" ||
        !canAnswer(room, message) ||
        !value.trim()
      )
        return Promise.resolve();
      const values =
        kind === "permission" &&
        permissionAsk(message) &&
        !choicesOf(message.choices)?.closed
          ? ["Aprovar", "Negar"]
          : kind === "card"
            ? Object.values(
                cardView(message.card, room.id)?.elements || {},
              ).flatMap((el) =>
                el.type === "Button" ? [el.props.value || el.props.label] : [],
              )
            : [];
      if (!values.includes(value)) return Promise.resolve();
      return run(
        {
          t: "msg",
          thread: message.thread,
          text: value,
          files: [],
          reply_to: messageId,
          // One click = one answer: the room returns the first one if this send repeats.
          client_id: crypto.randomUUID(),
          sent_via: "web",
        },
        { kind: "reply" },
        request,
        () => void api.reply(value, request),
      );
    },
    vote(option: number, request: RequestRoomCommand): Promise<void> {
      const poll = message?.poll ? room?.polls?.[message.poll] : undefined;
      if (
        !active ||
        !room ||
        !message ||
        operation ||
        !room.members.includes(room.me) ||
        !poll ||
        poll.closed ||
        !Number.isInteger(option) ||
        option < 0 ||
        option >= poll.options.length
      )
        return Promise.resolve();
      return run(
        { t: "vote", id: poll.id, opt: option },
        {
          kind: "vote",
          identity: pollIdentity(poll),
          option,
          desired: !poll.votes[option]?.includes(room.me),
        },
        request,
        () => void api.vote(option, request),
      );
    },
    close(request: RequestRoomCommand) {
      const poll = message?.poll ? room?.polls?.[message.poll] : undefined;
      if (
        !active ||
        !room ||
        !message ||
        operation ||
        !poll ||
        !canClosePoll(room, poll)
      )
        return Promise.resolve();
      return run(
        { t: "poll.close", id: poll.id },
        { kind: "close", identity: pollIdentity(poll) },
        request,
      );
    },
    /** "Tentar de novo" of AnswerStatus: sends the answer that did not go again. */
    retry() {
      const run = lastAnswer;
      lastAnswer = undefined;
      if (active && state.phase === "error") run?.();
    },
    dispose() {
      active = false;
      // Its "Tentar de novo" goes with it: in another room it would do nothing.
      if (failure !== undefined) snackbar.dismiss({ id: failure });
      lastAnswer = undefined;
      action.reset(null);
      operation = undefined;
      room = undefined;
      message = undefined;
      identity = undefined;
    },
  };
  return api;
}
