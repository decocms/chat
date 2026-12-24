// What "done" is for each kind of wait (MeWait.ref): the actions the one bar over the composer offers (ComposerAsk),
// the same in a room, in the Inbox and in the Home's workspace. Pure: it says what each action does; the caller runs it.
//   m  a message for you:        Responder (your reply resolves it) · ✓ Feito (resolves it, with Desfazer)
//   t  your task in review:      no card and no actions: a chip over the composer goes to the agent's message that
//                                asks for the ok (reviewJumps; shared/reviewAsk.ts, the wait's `about`; Pamela, deco.chat
//                                thread 3bf05c29). You answer the agent there, in the conversation.
//   a  your Claude's question:   its choices (an answer that replies to it) · Outra coisa… (the composer)
//   b  your agent stopped:       no bar and no pill. The line under the message says it, with its button (chat/stopped.ts),
//                                and a bar that comes and goes here would move the chat. The Inbox still lists it.
//   e  an open thread of yours:  Marcar feito (the thread is done) · Ainda não (this tab stops asking)
// Every wait in /api/me is for the person who reads it, so "Feito" only ever shows to the person the wait is for.
import type { RoomCommand } from "../../../shared/commands";
import { choicesOf } from "../chat-interactive/model";
import { reviewAgentName, reviewAsk } from "../../../shared/reviewAsk";

export type DoneWait = {
  ref: string;
  thread: string;
  text: string;
  author: string;
  about?: string | null;
  ts?: number;
};
/** What an action does. `compose`: the composer takes the turn (its reply resolves the wait on the server). */
export type DoneEffect =
  | { kind: "compose" }
  | { kind: "resolve"; undo: boolean }
  | { kind: "command"; command: RoomCommand }
  | { kind: "answer"; text: string }
  | { kind: "dismiss" };
export type DoneAction = {
  /** The button's text, in Portuguese (the app's copy translates it). */
  label: string;
  effect: DoneEffect;
  /** The main action (the first, Enter's). */
  primary?: boolean;
  /** A ✓ before the label. */
  check?: boolean;
};

/** The kinds the bar handles, in the order it shows them (a › m › t › e). */
export const DONE_ORDER = ["a", "m", "t", "e"] as const;
export type DoneKind = (typeof DONE_ORDER)[number];
export const doneKind = (wait: Pick<DoneWait, "ref">): DoneKind | null =>
  (DONE_ORDER as readonly string[]).includes(wait.ref[0] ?? "")
    ? (wait.ref[0] as DoneKind)
    : null;

/** The bar's title for a wait, in Portuguese. */
export function doneTitle(wait: Pick<DoneWait, "ref">): string {
  switch (doneKind(wait)) {
    case "a":
      return "Seu Claude pergunta";
    case "m":
      return "Uma mensagem pra você";
    case "e":
      return "Isso foi entregue. Marcar a thread como feita?";
    default:
      return "";
  }
}

/** The actions for a wait, the main one first. Nothing for a kind the bar does not know. */
export function doneActions(wait: DoneWait): DoneAction[] {
  const id = wait.ref.slice(1);
  switch (doneKind(wait)) {
    case "m":
      return [
        { label: "Responder", effect: { kind: "compose" }, primary: true },
        {
          label: "Feito",
          effect: { kind: "resolve", undo: true },
          check: true,
        },
      ];
    case "a": {
      const choices = choicesOf(wait.about ?? null);
      const options =
        choices && !choices.multi && !choices.closed ? choices.options : [];
      return [
        ...options.map((option, index): DoneAction => ({
          label: option,
          effect: { kind: "answer", text: option },
          primary: index === 0,
        })),
        {
          label: "Outra coisa…",
          effect: { kind: "compose" },
          primary: !options.length,
        },
      ];
    }
    case "e":
      return [
        {
          label: "Marcar feito",
          effect: {
            kind: "command",
            command: { t: "epic.status", id, status: "done" },
          },
          primary: true,
          check: true,
        },
        { label: "Ainda não", effect: { kind: "dismiss" } },
      ];
    default:
      return [];
  }
}

/** The wait the bar shows first: the highest kind, then the oldest of it. */
export function firstDone<T extends DoneWait & { ts?: number }>(
  waits: readonly T[],
  kinds: readonly DoneKind[] = DONE_ORDER,
): T | undefined {
  return [...waits]
    .filter((wait) => {
      const kind = doneKind(wait);
      return !!kind && kinds.includes(kind);
    })
    .sort(
      (a, b) =>
        DONE_ORDER.indexOf(doneKind(a)!) - DONE_ORDER.indexOf(doneKind(b)!) ||
        (a.ts ?? 0) - (b.ts ?? 0),
    )[0];
}

/** The thread's tasks of yours in review that have a message to go to (the agent's ask, the wait's about.msg), the
 *  oldest ask first: each click on the chip goes to the next one. A wait with no message (an older row, a review a
 *  person chose with no agent post) is not in the chip: the Inbox still lists it. */
export function reviewJumps<T extends DoneWait>(
  waits: readonly T[],
): { wait: T; msg: number }[] {
  return waits
    .filter((wait) => doneKind(wait) === "t")
    .flatMap((wait) => {
      const msg = reviewAsk(wait.about).msg;
      return msg ? [{ wait, msg }] : [];
    })
    .sort((a, b) => a.msg - b.msg);
}

/** The chip over the composer: "<agent> pede seu ok · <task>" for one, "N esperando você" for two or more. `t`
 *  translates. */
export function reviewChip(
  jumps: readonly { wait: Pick<DoneWait, "about" | "text"> }[],
  t: (pt: string, vars?: Record<string, string | number>) => string,
) {
  const first = jumps[0];
  if (!first) return "";
  if (jumps.length > 1) return t("{n} esperando você", { n: jumps.length });
  const agent = reviewAsk(first.wait.about).agent;
  const name = agent ? reviewAgentName(agent) : t("Um agent");
  return `${t("{name} pede seu ok", { name })} · ${first.wait.text}`;
}
