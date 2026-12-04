// The one state badge (StateBadge.svelte) of a thread, a room, a DM or the tray: what waits on you, in one pill.
// Pure. Priority b › a › m › t › r › u › unread › news › e. The pill shows the glyph of the highest state and the
// number of actions that wait on you (shared/needsYou.ts) when it is more than 1. Every pill is red (Gimenes #8854);
// the tier only picks the pulse and the label. u is the news of a thread that is for you (shared/threadForYou.ts):
// 1 per thread, gone once you read it. A thread that is not for you shows its news as a small dot, never a number
// (`news`), so a room's number stays the sum of its threads. A hollow ring for a thread of yours (orange once it stood
// still for 3 days). Unread and news show only when nothing waits on you.
import { needsYou } from "../../../shared/needsYou";
import { threadWait } from "../../../shared/threadWait";
import type { IconName } from "../../lib/studio/icons";

export type BadgeKind = "b" | "a" | "m" | "t" | "r" | "u";
export const BADGE_ORDER: readonly BadgeKind[] = ["b", "a", "m", "t", "r", "u"];
export type BadgeWait = { ref: string; text: string; author: string };
export type StateBadgeInput = {
  /** The waits on you here (MeWait, with the optimistic overlay). */
  waits?: readonly BadgeWait[];
  /** The number to show (shared/needsYou.ts: /api/me's counts, which have no cap); left out: counted from `waits`. */
  count?: number;
  /** Unread messages here, or "dot" when only agents wrote. */
  unread?: number | "dot" | null;
  /** New messages in a thread that is not for you: a small dot, no number. */
  news?: boolean;
  /** A thread of yours, open (with no e wait in `waits`: a quiet one). */
  own?: boolean;
};
export type BadgeTier = "block" | "you" | "news";
export type StateBadgeModel =
  | {
      kind: "wait";
      /** The highest state; null when the waits behind the number are not in the list (past its cap). */
      top: BadgeKind | null;
      tier: Exclude<BadgeTier, "news">;
      count: number;
      pulse: boolean;
    }
  | { kind: "unread"; n: number | "dot"; tier: "news" }
  | { kind: "news" }
  | { kind: "own"; stale: boolean };
export type BadgeCopy = (pt: string, vars?: Record<string, number>) => string;

export const BADGE_ICON: Record<BadgeKind, IconName> = {
  b: "alert-circle",
  a: "help-circle",
  m: "at-sign",
  t: "check",
  r: "reverse-left",
  u: "message-circle-01",
};

/** How many waits of each kind, in priority order (an e is not a kind: it is the ring). */
export function badgeKinds(waits: readonly BadgeWait[]) {
  const n: Partial<Record<BadgeKind, number>> = {};
  for (const wait of waits) {
    const kind = wait.ref[0] as BadgeKind;
    if (BADGE_ORDER.includes(kind)) n[kind] = (n[kind] ?? 0) + 1;
  }
  return BADGE_ORDER.filter((kind) => n[kind]).map((kind) => ({
    kind,
    n: n[kind]!,
  }));
}

/** The thread wait (e) here: stale once @vibe called you about it. */
const ownThread = (waits: readonly BadgeWait[]) => {
  for (const wait of waits) {
    const thread = threadWait(wait);
    if (thread) return thread;
  }
  return null;
};

export function stateBadge(input: StateBadgeInput): StateBadgeModel | null {
  const waits = input.waits ?? [];
  const kinds = badgeKinds(waits);
  const count = input.count ?? needsYou(waits);
  const top = kinds[0]?.kind ?? null;
  const thread = ownThread(waits);
  if (top || (count > 0 && !thread))
    return {
      kind: "wait",
      top,
      tier: top === "b" || top === "a" ? "block" : "you",
      count,
      pulse: top === "b",
    };
  if (input.unread) return { kind: "unread", n: input.unread, tier: "news" };
  if (input.news) return { kind: "news" };
  if (thread || input.own) return { kind: "own", stale: !!thread?.stale };
  return null;
}

const TIP: Record<BadgeKind, [one: string, many: string]> = {
  b: [
    "Seu agent está travado no terminal, esperando sua permissão",
    "{n} agents seus travados no terminal",
  ],
  a: ["Seu agent te fez uma pergunta", "Seu agent te fez {n} perguntas"],
  m: ["Uma mensagem pra você", "{n} mensagens pra você"],
  t: ["Uma tarefa sua em revisão", "{n} tarefas suas em revisão"],
  r: ["Chegou a resposta do seu pedido", "{n} respostas aos seus pedidos"],
  u: ["Novidade numa conversa sua", "Novidade em {n} conversas suas"],
};
const SHORT: Record<BadgeKind, string> = {
  b: "agent travado",
  a: "pergunta do agent",
  m: "mensagem pra você",
  t: "tarefa em revisão",
  r: "resposta ao seu pedido",
  u: "novidade numa conversa sua",
};

/** The badge's tooltip, one line per state, in the app's language. */
export function badgeTip(input: StateBadgeInput, t: BadgeCopy): string[] {
  const waits = input.waits ?? [];
  const lines = badgeKinds(waits).map(({ kind, n }) =>
    n > 1 ? t(TIP[kind][1], { n }) : t(TIP[kind][0]),
  );
  if (input.unread === "dot") lines.push(t("Só agents escreveram"));
  else if (input.unread)
    lines.push(
      input.unread === 1
        ? t("1 mensagem não lida")
        : t("{n} mensagens não lidas", { n: input.unread }),
    );
  else if (input.news) lines.push(t("Mensagens novas"));
  const thread = ownThread(waits);
  if (thread?.stale) lines.push(t("Thread sua parada há 3 dias"));
  else if (thread?.ready) lines.push(t("Thread sua, pronta pra fechar"));
  else if (input.own) lines.push(t("Thread sua, aberta"));
  return lines;
}

/** The badge's label for a screen reader: "Espera você: agent travado, mensagem pra você; 3 não lidas". */
export function badgeLabel(input: StateBadgeInput, t: BadgeCopy): string {
  const waits = input.waits ?? [];
  const parts: string[] = [];
  const kinds = badgeKinds(waits);
  if (kinds.length)
    parts.push(
      `${t("Espera você:")} ${kinds
        .map(({ kind, n }) => (n > 1 ? `${n} × ` : "") + t(SHORT[kind]))
        .join(", ")}`,
    );
  else {
    const count = input.count ?? needsYou(waits);
    if (count && !ownThread(waits))
      parts.push(
        count === 1
          ? t("1 coisa esperando você")
          : t("{n} coisas esperando você", { n: count }),
      );
  }
  if (input.unread === "dot") parts.push(t("só agents escreveram"));
  else if (input.unread)
    parts.push(
      input.unread === 1
        ? t("1 não lida")
        : t("{n} não lidas", { n: input.unread }),
    );
  else if (input.news) parts.push(t("mensagens novas"));
  const thread = ownThread(waits);
  if (thread?.stale) parts.push(t("sua thread, parada"));
  else if (thread || input.own) parts.push(t("sua thread"));
  return parts.join("; ");
}
