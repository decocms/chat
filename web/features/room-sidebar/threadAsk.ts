// What waits on you in a thread (`InboxAsk`), from its waits (/api/me), and how a row says it: the one path of a room's
// list (InboxList) and of the Inbox's (ThreadInbox), through ThreadRow. Pure.
import type { MeWait } from "../../../shared/state/types";
import { urgentThreadWait, threadWait } from "../../../shared/threadWait";
import { broadcastWait, type BroadcastMode } from "../../../shared/broadcast";
import { dueLabel } from "../broadcasts/model";
import { messageIdentity, plainWaitText } from "../home/model";
import { threadWhy, type ThreadRowCopy } from "./threadRow";
import { reviewAsk } from "../../../shared/reviewAsk";

/** How soon an ask needs you: your agent is stopped (high), a person or a review waits (medium), a thread of yours
 *  is ready to close or stood still (low). */
export type InboxPriority = "high" | "medium" | "low";
/** What waits on you in a thread, from its wait (/api/me): b your agent is blocked in the terminal, a your agent
 *  asks (with choices), m someone asks you (Jev read the message as a reply, decision, approval, review or action
 *  for you), t your task is in review, c a broadcast to mark done or read (shared/broadcast.ts), e your open thread
 *  is ready to close or stood still. */
export type InboxAskKind =
  "blocked" | "question" | "ask" | "review" | "broadcast" | "close" | "stale";
export type InboxAsk = {
  kind: InboxAskKind;
  priority: InboxPriority;
  /** Who asks (an m wait: a person, or the owner of the agent that wrote it). */
  from: { email: string; name: string | null } | null;
  /** The request in one line (the wait's text, flattened when written); "" when the wait carries none. */
  text: string;
  /** The message to open (m, a, b, and t: the ask): the room scrolls to it and lights it. */
  messageId: number | undefined;
  ts: number;
  /** The other asks in the same thread. */
  more: number;
  /** A broadcast (c): Feito or Ciente, and its due day. */
  broadcast?: { mode: BroadcastMode; due: string | null };
};

export const PRIORITY_RANK: Record<InboxPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};
/** An agent's opener before its question ("⏸ Seu agent precisa de você na tela dele: …"): the row says it already. */
const AGENT_OPENER = /^(?:Seu|Your) (?:agent|Claude)[^:]{0,60}:\s*/u; // raw-text: waits.text, flattened when written

/** One wait as an ask, or null when it asks nothing of you (u: unread only; e: an open thread that is not urgent). */
export function waitAsk(wait: MeWait): Omit<InboxAsk, "more"> | null {
  const kind: InboxAskKind | null = wait.ref.startsWith("b")
    ? "blocked"
    : wait.ref.startsWith("a")
      ? "question"
      : wait.ref.startsWith("m")
        ? "ask"
        : wait.ref.startsWith("t")
          ? "review"
          : wait.ref.startsWith("c")
            ? "broadcast"
            : urgentThreadWait(wait)
              ? threadWait(wait)?.stale
                ? "stale"
                : "close"
              : null;
  if (!kind) return null;
  // A task in review goes to the agent's message that asks for the ok (shared/reviewAsk.ts).
  const message =
    /^[mab](\d+)$/.exec(wait.ref)?.[1] ??
    (kind === "review" ? reviewAsk(wait.about).msg : undefined);
  return {
    kind,
    priority:
      kind === "blocked" || kind === "question"
        ? "high"
        : kind === "ask" || kind === "review" || kind === "broadcast"
          ? "medium"
          : "low",
    from:
      (kind === "ask" || kind === "broadcast") &&
      wait.author &&
      wait.author !== "ai"
        ? { email: wait.author, name: wait.author_name }
        : null,
    // A thread or broadcast wait's text is machine-readable (shared/threadWait.ts, shared/broadcast.ts): the reason
    // says it.
    text:
      kind === "close" || kind === "stale" || kind === "broadcast"
        ? ""
        : plainWaitText(wait.text).replace(AGENT_OPENER, ""),
    messageId: messageIdentity(message),
    ts: wait.ts,
    ...(kind === "broadcast"
      ? { broadcast: broadcastWait(wait) ?? { mode: "done", due: null } }
      : {}),
  };
}

/** The most urgent ask among a thread's waits (then the newest), with how many more there are; null: none. */
export function inboxAsk(waits: readonly MeWait[]): InboxAsk | null {
  const asks = waits
    .map(waitAsk)
    .filter((ask): ask is Omit<InboxAsk, "more"> => !!ask)
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.ts - a.ts,
    );
  const first = asks[0];
  return first ? { ...first, more: asks.length - 1 } : null;
}

/** What a menu's "Dispensar" has seen of a row, by what its second line says (InboxRow): the ask's message, else the
 *  draft (no message), else the last line. */
export function dismissSeenId(
  row: { ask: InboxAsk | null; lastId: number | undefined },
  draft?: string,
): number {
  if (row.ask) return row.ask.kind === "review" ? 0 : (row.ask.messageId ?? 0);
  return draft ? 0 : (row.lastId ?? 0);
}

export type AskView = {
  reason: string;
  text: string;
  next: string;
  nextLabel: string;
};
/** An ask in words: why it waits (who asks what), the request, and what you do next. No priority pill: the priority
 *  shows only in chat's summary of the day (Pamela, 2026-12-17). The name is the wait's, else the address book's. */
export function askView(
  ask: InboxAsk,
  name: (email: string) => string,
  lang: "pt" | "en",
  t: ThreadRowCopy,
): AskView {
  const who = ask.from ? ask.from.name || name(ask.from.email) : null;
  const words = (): [reason: string, next: string] => {
    switch (ask.kind) {
      case "blocked":
        return [
          t("Seu agent precisa de você na tela dele"),
          t("Responder ao agent na tela dele"),
        ];
      case "question":
        return [t("Seu agent pergunta"), t("Responder ao agent")];
      case "ask":
        return who
          ? [
              t("{name} pede algo a você", { name: who }),
              t("Responder a {name}", { name: who }),
            ]
          : [t("Pedem algo a você"), t("Responder")];
      case "review":
        return [t("Sua tarefa está em revisão"), t("Revisar a tarefa")];
      case "broadcast":
        return [
          [
            t("Comunicado de {name}", { name: who ?? "" }),
            ask.broadcast?.due
              ? t("prazo {date}", { date: dueLabel(ask.broadcast.due, lang) })
              : "",
          ]
            .filter(Boolean)
            .join(" · "),
          ask.broadcast?.mode === "ack"
            ? t("Marcar como ciente")
            : t("Marcar como feito"),
        ];
      case "stale":
        return [t("Parada há 3 dias"), t("Decidir o próximo passo")];
      case "close":
        return [t("Pronta pra fechar"), t("Marcar como feita")];
    }
  };
  const [reason, next] = words();
  return {
    reason,
    text: ask.text,
    next: ask.more ? `${next} · ${t("e mais {n}", { n: ask.more })}` : next,
    nextLabel: t("Próxima ação"),
  };
}

/** The tooltip's lines on why the row is there: what is asked of you and what you do next, else why the thread is for
 *  you (`why`; null: it is not). "need" is not a reason: a thread that asks something of you now has its ask, and an
 *  old "need" (it only grows) says nothing about now. */
export function whyLines(
  ask: AskView | null,
  why: readonly string[] | null | undefined,
  t: ThreadRowCopy,
): string[] {
  if (ask)
    return [
      ask.reason,
      ...(ask.text ? [`“${ask.text.replace(/\s+/g, " ").trim()}”`] : []), // raw-text: waits.text, flattened when written
      `${ask.nextLabel}: ${ask.next}`,
    ];
  if (!why) return [];
  return [
    threadWhy(
      why.filter((reason) => reason !== "need"),
      t,
    ) ?? `${t("Pra você:")} ${t("você acompanha esta thread")}`,
  ];
}
