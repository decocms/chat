import type { TriagePeekItem } from "../../../../shared/schemas";
import type { BriefRow, Receipt } from "../brief";
import type { BriefWords } from "../day/words";

/** What the item is: "decidir", "parece concluída" or "parada há 3 dias". */
export function placeOf({ t, age, verb }: BriefWords, row: BriefRow) {
  if (row.group === "needs") return verb(row.verb);
  return row.group === "done"
    ? t("parece concluída")
    : t("parada há {t}", { t: age(row.since) });
}

/** What you did with the item, on its stamp. */
export function stampOf({ t }: BriefWords, did: Receipt["did"]) {
  if (did === "done") return { icon: "check", text: t("concluída") } as const;
  if (did === "snoozed") return { icon: "clock", text: t("adiada") } as const;
  if (did === "kept") return { icon: "x", text: t("mantida aberta") } as const;
  if (did === "dismissed")
    return {
      icon: "bell-off-01",
      text: t("dispensada até precisar de você"),
    } as const;
  return { icon: "corner-down-right", text: t("respondida") } as const;
}

/** Why an open item came back: "answer" is a new answer since you acted on it. */
export function backOf(
  { t, back }: BriefWords,
  row: BriefRow,
  answered: boolean,
) {
  if (answered) return { why: "answer", text: t("nova resposta") };
  if (row.group !== "needs" || !row.back) return null;
  return { why: row.back, text: back(row.back) };
}

/** "Resumo da thread": the thread doc's **Agora:** paragraph from the server; without one, the brief's own line. */
export function summaryOf(
  { t, proof }: BriefWords,
  row: BriefRow,
  peek: TriagePeekItem | undefined,
) {
  if (peek?.summary) return peek.summary;
  if (row.group === "done") return proof(row);
  if (row.group === "needs") {
    if (!row.line) return row.title;
    return row.who ? `${row.who}: ${row.line}` : row.line;
  }
  const waits = row.who ? t("espera {name}", { name: row.who.name }) : "";
  const line = row.line ? `${t("você")}: ${row.line}` : "";
  return [waits, line].filter(Boolean).join(" · ") || row.title;
}

/** The thread's last line we know of: who wrote it and what. */
export function lastLine({ t }: BriefWords, row: BriefRow) {
  if (row.group === "needs")
    return row.line ? { who: row.who ?? row.room, text: row.line } : null;
  if (row.group === "done")
    return row.quote ? { who: row.room, text: row.quote } : null;
  return row.line ? { who: t("Você"), text: row.line } : null;
}

/** 2–3 short answers, shown only while you reply. */
export function shortAnswers({ t, remind }: BriefWords, row: BriefRow) {
  if (row.group === "needs")
    return [
      t("Pode seguir."),
      t("Vou olhar e volto aqui."),
      t("Me explica melhor?"),
    ];
  if (row.group === "done") return [t("Pode fechar."), t("Falta algo?")];
  return [remind(row), t("Ainda precisa disso?")].filter(Boolean);
}
