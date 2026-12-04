// What "done" is for each kind of wait (MeWait.ref): the actions the one bar over the composer offers (ComposerAsk),
// the same in a room, in the Inbox and in the Home's workspace. Pure: it says what each action does; the caller runs it.
//   m  a message for you:        Responder (your reply resolves it) · ✓ Feito (resolves it, with Desfazer)
//   r  the answer to a request:  ✓ Ciente (resolves it); a reply resolves it too
//   t  your task in review:      Aprovar (task done) · Devolver (task back to doing)
//   a  your Claude's question:   its choices (an answer that replies to it) · Outra coisa… (the composer)
//   b  your agent stuck:         Responder · ✓ Feito
//   e  an open thread of yours:  Marcar feito (the thread is done) · Ainda não (this tab stops asking)
// Every wait in /api/me is for the person who reads it, so "Feito" only ever shows to the person the wait is for.
import type { RoomCommand } from "../../../shared/commands";
import { choicesOf } from "../chat-interactive/model";

export type DoneWait = {
  ref: string;
  thread: string;
  text: string;
  author: string;
  about?: string | null;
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

/** The kinds the bar handles, in the order it shows them (the badge's priority: b › a › m › t › r › e). */
export const DONE_ORDER = ["b", "a", "m", "t", "r", "e"] as const;
export type DoneKind = (typeof DONE_ORDER)[number];
export const doneKind = (wait: Pick<DoneWait, "ref">): DoneKind | null =>
  (DONE_ORDER as readonly string[]).includes(wait.ref[0] ?? "")
    ? (wait.ref[0] as DoneKind)
    : null;

/** The bar's title for a wait, in Portuguese. */
export function doneTitle(wait: Pick<DoneWait, "ref">): string {
  switch (doneKind(wait)) {
    case "b":
      return "Seu agent espera você no terminal";
    case "a":
      return "Seu Claude pergunta";
    case "m":
      return "Uma mensagem pra você";
    case "t":
      return "Uma tarefa sua em revisão";
    case "r":
      return "Chegou a resposta do seu pedido";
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
    case "b":
      return [
        { label: "Responder", effect: { kind: "compose" }, primary: true },
        {
          label: "Feito",
          effect: { kind: "resolve", undo: true },
          check: true,
        },
      ];
    case "r":
      return [
        {
          label: "Ciente",
          effect: { kind: "resolve", undo: false },
          primary: true,
          check: true,
        },
        { label: "Responder", effect: { kind: "compose" } },
      ];
    case "t":
      return [
        {
          label: "Aprovar",
          effect: {
            kind: "command",
            command: { t: "task.status", id, status: "done" },
          },
          primary: true,
          check: true,
        },
        {
          label: "Devolver",
          effect: {
            kind: "command",
            command: { t: "task.status", id, status: "doing" },
          },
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
