import type { BriefBack, BriefSweepWhy } from "../../../../shared/inboxBrief";
import type { Translate } from "../../../lib/translate";
import {
  remindTag,
  type briefGroups,
  type BriefRow,
  type ReceiptCounts,
} from "../brief";

type Totals = ReturnType<typeof briefGroups>["total"];
/** A part of the greeting: what needs you is the strong one. */
export type HeadlinePart = { strong: boolean; text: string };

/** What the summary of the day says. */
export function briefWords(t: Translate, ago: (ts: number) => string) {
  /** One count, in words: `one` for 1, `many` with {n}, nothing for 0. */
  const count = (n: number, one: string, many: string) =>
    n === 1 ? t(one, { n: 1 }) : n ? t(many, { n }) : "";
  const verb = (v: string) => {
    if (v === "decide") return t("decidir");
    if (v === "approve") return t("aprovar");
    if (v === "review") return t("revisar");
    if (v === "do") return t("fazer");
    if (v === "confirm") return t("confirmar");
    return t("responder");
  };
  return {
    t,
    age: ago,
    count,
    verb,
    hello(ts: number) {
      const h = new Date(ts).getHours();
      return h < 12 ? t("Bom dia") : h < 18 ? t("Boa tarde") : t("Boa noite");
    },
    headline: (total: Totals): HeadlinePart[] =>
      [
        {
          strong: true,
          text: count(
            total.needs,
            "{n} precisa de você",
            "{n} precisam de você",
          ),
        },
        {
          strong: false,
          text: count(
            total.done,
            "{n} parece concluída",
            "{n} parecem concluídas",
          ),
        },
        {
          strong: false,
          text: count(total.stuck, "{n} está parada", "{n} estão paradas"),
        },
      ].filter((part) => part.text),
    /** Why a row looks done, in a few words. */
    proof(d: { proof: string; quote?: string }) {
      if (d.proof === "said") return `“${d.quote ?? ""}”`;
      return d.proof === "tasks"
        ? t("tarefas feitas")
        : t("entregue pelo agent");
    },
    /** Why a dismissed thread came back ("voltou: seu Claude pede ok"). */
    back(b: BriefBack) {
      if (b === "restored") return t("você trouxe de volta");
      if (b === "agent") return t("seu agent pede ok");
      if (b === "mention") return t("mencionaram você");
      if (b === "review") return t("tarefa sua em revisão");
      if (b === "task") return t("tarefa atribuída a você");
      if (b === "reminder") return t("lembrete para você");
      return t("comunicado para você");
    },
    /** Why "Dispensar N paradas…" offers a row. */
    why(w: BriefSweepWhy) {
      if (w === "resolved") return t("quem pediu já resolveu");
      return w === "moved"
        ? t("a conversa seguiu sem você")
        : t("você leu e seguiu em frente");
    },
    /** "Lembrar": your short line in the thread. */
    remind: (row: BriefRow) =>
      row.group === "stuck" && row.who
        ? t("{tag} consegue dar uma olhada aqui?", { tag: remindTag(row.who) })
        : "",
    /** "4 concluídas · 3 adiadas · 1 respondida · 3 dispensadas · 1 mantida aberta". */
    counts: (c: ReceiptCounts) =>
      [
        count(c.done, "1 concluída", "{n} concluídas"),
        count(c.snoozed, "1 adiada", "{n} adiadas"),
        count(c.replied, "1 respondida", "{n} respondidas"),
        count(c.dismissed, "1 dispensada", "{n} dispensadas"),
        count(c.kept, "1 mantida aberta", "{n} mantidas abertas"),
      ]
        .filter(Boolean)
        .join(" · "),
    /** "O que vem agora": when what you snoozed and what you dismissed come back. */
    next: (c: ReceiptCounts) =>
      [
        count(
          c.snoozed,
          "A adiada volta amanhã às 9h, no próximo resumo.",
          "As adiadas voltam amanhã às 9h, no próximo resumo.",
        ),
        count(
          c.dismissed,
          "A dispensada volta quando alguém precisar de você.",
          "As dispensadas voltam quando alguém precisar de você.",
        ),
      ]
        .filter(Boolean)
        .join(" ") || t("O próximo resumo chega amanhã às 9h."),
  };
}
export type BriefWords = ReturnType<typeof briefWords>;
