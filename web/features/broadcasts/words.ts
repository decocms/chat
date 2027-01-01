import type {
  BroadcastCounts,
  BroadcastTrack,
} from "../../../shared/broadcast";
import type { BroadcastPreviewResult } from "../../../shared/schemas";
import {
  dueLabel,
  type broadcastCardState,
  type BroadcastDraftAudience,
  type BroadcastPerson,
  type Copy,
  type TrackFilter,
} from "./model";

// The broadcast screens' texts that have a value in them.
type Lang = "pt" | "en";
type CardState = NonNullable<ReturnType<typeof broadcastCardState>>;

const joined = (parts: readonly string[]) => parts.filter(Boolean).join(" · ");
const dueText = (due: string | null | undefined, lang: Lang, t: Copy) =>
  due ? t("prazo {date}", { date: dueLabel(due, lang) }) : "";
const peopleText = (n: number, t: Copy) =>
  n === 1 ? t("1 pessoa") : t("{n} pessoas", { n });

// ---- the recipient's card (BroadcastCard) ----

export function cardTitle(
  card: CardState,
  name: (email: string) => string,
  t: Copy,
) {
  if (card.mine) return t("Para você");
  return card.recipient
    ? t("Para {name}", { name: name(card.recipient) })
    : t("Comunicado");
}
function cardStateText(card: CardState, t: Copy) {
  if (card.done) return card.mode === "ack" ? t("ciente") : t("feito");
  if (!card.mine) return t("pendente");
  return card.mode === "ack"
    ? t("confirme que leu")
    : t("marque quando terminar");
}
export const cardLine = (card: CardState, lang: Lang, t: Copy) =>
  joined([dueText(card.due, lang, t), cardStateText(card, t)]);

// ---- the sender's tracking (BroadcastTracker, BroadcastPanel) ----

export const trackTitle = (title: string, t: Copy) =>
  t("Comunicado: {title}", { title });
/** "3 pessoas · prazo sex., 19/12 · enviado 14:02". */
export const trackLine = (
  track: Pick<BroadcastTrack, "due" | "created_at">,
  people: number,
  lang: Lang,
  t: Copy,
  when: (ts: number) => string,
) =>
  joined([
    peopleText(people, t),
    dueText(track.due, lang, t),
    t("enviado {when}", { when: when(track.created_at) }),
  ]);
/** "leram 2 · responderam 1 · …": what else is known of the people. */
export const countsLine = (c: BroadcastCounts, t: Copy) =>
  joined([
    t("leram {n}", { n: c.read }),
    t("responderam {n}", { n: c.replied }),
    c.queued ? t("enviando {n}", { n: c.queued }) : "",
    c.failed ? t("não entregue {n}", { n: c.failed }) : "",
    c.dismissed ? t("dispensados {n}", { n: c.dismissed }) : "",
  ]);
/** "Ana, bia +3": the first pending people, and how many more. */
export function pendingNames(track: BroadcastTrack) {
  const names = track.pending
    .map((p) => p.name?.trim() || p.email.split("@")[0])
    .join(", ");
  const more = track.counts.pending - track.pending.length;
  return more > 0 ? `${names} +${more}` : names;
}
export const nudgeText = (pending: number, t: Copy) =>
  pending === 1
    ? t("Lembrar 1 pendente")
    : t("Lembrar {n} pendentes", { n: pending });
export const nudgeAgainText = (sent: boolean, when: string, t: Copy) =>
  sent
    ? t("Lembrete enviado. De novo {when}", { when })
    : t("Lembrar de novo {when}", { when });
export const closedText = (when: string, t: Copy) =>
  t("Encerrado {when}", { when });
export function filterText(
  filter: TrackFilter,
  mode: BroadcastTrack["mode"],
  t: Copy,
) {
  switch (filter) {
    case "pending":
      return t("Pendentes");
    case "done":
      return mode === "ack" ? t("Cientes") : t("Feitos");
    case "replied":
      return t("Com resposta");
    case "out":
      return t("Fora da conta");
  }
}
export function nobodyText(filter: TrackFilter, t: Copy) {
  switch (filter) {
    case "pending":
      return t("Ninguém pendente.");
    case "done":
      return t("Ninguém marcou ainda.");
    case "replied":
      return t("Ninguém respondeu ainda.");
    case "out":
      return t("Ninguém fora da conta.");
  }
}
export const dismissText = (name: string, t: Copy) =>
  t("Dispensar {name}", { name });
export const dismissedText = (name: string, t: Copy) =>
  t("{name} saiu da conta: sem lembrete e sem pendência.", { name });

// ---- the create screen (BroadcastComposer) ----

export function composerLine(
  step: "audience" | "write",
  count: number,
  t: Copy,
) {
  if (step === "audience")
    return t(
      "Cada pessoa recebe uma thread na DM com você e marca quando fizer.",
    );
  return count === 1 ? t("Para 1 pessoa") : t("Para {n} pessoas", { n: count });
}
export const domainText = (domain: string, t: Copy) =>
  t("Todos de @{domain}", { domain });
export const roomText = (room: string, t: Copy) => t("Sala: {room}", { room });
const removeText = (name: string, t: Copy) => t("Tirar {name}", { name });
export const excludeText = (name: string, t: Copy) =>
  t("Tirar {name} da lista", { name });
export const countText = peopleText;
export const limitsText = (max: number, day: number, t: Copy) =>
  t(
    "No máximo {max} pessoas por comunicado e {day} comunicados por dia. Só quem você já pode chamar na DM.",
    { max, day },
  );
export const overText = (count: number, max: number, t: Copy) =>
  t("Máximo de {max} pessoas.", { n: count, max });
export const moreText = (
  preview: Pick<BroadcastPreviewResult, "count" | "recipients">,
  t: Copy,
) => t("e mais {n}", { n: preview.count - preview.recipients.length });
export const dueButtonText = (due: string | null, lang: Lang, t: Copy) =>
  due ? dueText(due, lang, t) : t("Prazo (opcional)");
export const countdownText = (count: number, seconds: number, t: Copy) =>
  t("Enviando para {n} pessoas em {s} s", { n: count, s: seconds });
export const sendText = (count: number, t: Copy) =>
  count === 1
    ? t("Enviar para 1 pessoa")
    : t("Enviar para {n} pessoas", { n: count });

/** What you picked in "Para", in the order it shows: domains, rooms, people. */
export type AudienceChip = {
  kind: "domain" | "room" | "person";
  id: string;
  label: string;
  removeLabel: string;
  person?: BroadcastPerson;
};
export const audienceChips = (
  audience: BroadcastDraftAudience,
  t: Copy,
): AudienceChip[] => [
  ...audience.domains.map((domain) => ({
    kind: "domain" as const,
    id: domain,
    label: domainText(domain, t),
    removeLabel: removeText(`@${domain}`, t),
  })),
  ...audience.rooms.map((room) => ({
    kind: "room" as const,
    id: room.id,
    label: roomText(room.title, t),
    removeLabel: removeText(room.title, t),
  })),
  ...audience.people.map((person) => ({
    kind: "person" as const,
    id: person.email,
    label: person.name || person.email,
    removeLabel: removeText(person.name || person.email, t),
    person,
  })),
];
