// What "done" is for each kind of wait (MeWait.ref): the actions the one bar over the composer offers (ComposerAsk),
// the same in a room, in the Inbox and in the Home's workspace. Pure: it says what each action does; the caller runs it.
//   m  a message for you:        Responder (your reply resolves it) · ✓ Feito (resolves it, with Desfazer)
//   t  your task in review:      Aprovar (task done) · Pedir ajuste (a reason to the agent, task back to doing) · Depois
//                                (folds to the pill). Its card says who asks, what was delivered and the link
//                                (shared/reviewAsk.ts, the wait's `about`; Pamela, deco.chat thread 3bf05c29).
//   a  your Claude's question:   its choices (an answer that replies to it) · Outra coisa… (the composer)
//   b  your agent stuck:         Responder · ✓ Feito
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
  | { kind: "dismiss" }
  /** Pedir ajuste: a one-line reason goes to the agent in the thread, and the task goes back to doing. */
  | { kind: "adjust" };
export type DoneAction = {
  /** The button's text, in Portuguese (the app's copy translates it). */
  label: string;
  effect: DoneEffect;
  /** The main action (the first, Enter's). */
  primary?: boolean;
  /** A ✓ before the label. */
  check?: boolean;
};

/** The kinds the bar handles, in the order it shows them (b › a › m › t › e). */
export const DONE_ORDER = ["b", "a", "m", "t", "e"] as const;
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
    case "t":
      return [
        {
          label: "Aprovar",
          effect: {
            kind: "command",
            command: { t: "task.status", id, status: "done" },
          },
          primary: true,
        },
        { label: "Pedir ajuste", effect: { kind: "adjust" } },
        { label: "Depois", effect: { kind: "dismiss" } },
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

/** Who asks for the ok on a task in review: its agent's name ("Claude"), else "Um agent" (an older row). In Portuguese
 *  for the copy to translate. */
export const reviewWho = (wait: Pick<DoneWait, "about">) => {
  const agent = reviewAsk(wait.about).agent;
  return agent
    ? { name: reviewAgentName(agent), known: true }
    : { name: "Um agent", known: false };
};

/** The pill over the composer for the thread's tasks in review: "<agent> pede seu ok · <task>", or "· N tarefas" with
 *  two or more. `t` translates. */
export function reviewPill(
  wait: Pick<DoneWait, "about" | "text">,
  count: number,
  t: (pt: string, vars?: Record<string, string | number>) => string,
) {
  const who = reviewWho(wait);
  const name = who.known ? who.name : t(who.name);
  return `${t("{name} pede seu ok", { name })} · ${
    count > 1 ? t("{n} tarefas", { n: count }) : wait.text
  }`;
}
