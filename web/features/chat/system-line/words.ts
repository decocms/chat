import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import { askView, type AskDone } from "../../composer/asks";
import {
  agentOfPerson,
  prettyModel,
  type MessageFooter,
  type MessageStatus,
  type systemSummary,
} from "../model";

type Summary = ReturnType<typeof systemSummary>;
type Words = Pick<ChatBridge, "t">;

export const hasKind = (
  summary: Summary,
  kind: Summary["kinds"][number]["kind"],
) => summary.kinds.some((one) => one.kind === kind);

function answerText(vb: Words, { state, label }: AskDone) {
  switch (state) {
    case "approved":
      return vb.t("Aprovado");
    case "denied":
      return label ? `${vb.t("Negado")}: ${label}` : vb.t("Negado");
    case "terminal":
      return vb.t("foi pro terminal");
    case "dismissed":
      return vb.t("Fechado sem resposta");
    default:
      return label;
  }
}

function askedText(vb: Words, line: ChatMessage) {
  const view = askView(line);
  if (view.header) return view.header;
  if (view.kind === "plan") return vb.t("Plano");
  return view.kind === "permission" ? vb.t("Permissão") : vb.t("Pergunta");
}

/** An answered question's answer, as its compact line (AskLine) says it, and what was asked. */
export const askParts = (
  vb: Words,
  line: ChatMessage,
  done: AskDone | null | undefined,
) =>
  done
    ? { done, answer: answerText(vb, done), subject: askedText(vb, line) }
    : null;
export type AskParts = NonNullable<ReturnType<typeof askParts>>;

/** "Ana, Bia e mais 3". */
export function peopleText(vb: Words, people: readonly string[]) {
  const [a, b, c] = people;
  if (people.length > 3)
    return vb.t("{a}, {b} e mais {n}", { a: a!, b: b!, n: people.length - 2 });
  if (people.length === 3)
    return vb.t("{a}, {b} e {c}", { a: a!, b: b!, c: c! });
  if (people.length === 2) return vb.t("{a} e {b}", { a: a!, b: b! });
  return a ?? "";
}

export function kindText(vb: Words, kind: Summary["kinds"][number]["kind"]) {
  switch (kind) {
    case "reminder":
      return vb.t("lembretes");
    case "deploy":
      return vb.t("no ar");
    case "ask":
      return vb.t("perguntas");
    case "start":
      return vb.t("começaram a ouvir");
    case "stop":
      return vb.t("pararam de ouvir");
    case "join":
      return vb.t("entraram na sala");
    default:
      return vb.t("outros avisos");
  }
}

/** How an agent's run of a reminder ended, in a word ("fez", "parou"). */
export function stateText(vb: Words, { kind }: MessageStatus) {
  switch (kind) {
    case "done":
      return vb.t("fez");
    case "idle":
      return vb.t("parou");
    case "doing":
      return vb.t("fazendo");
    case "blocked":
      return vb.t("em pausa");
    default:
      return vb.t("aguardando");
  }
}

export const agentName = (
  vb: Pick<ChatBridge, "t" | "name">,
  row: { name?: string | null; who: string; email: string },
) => agentOfPerson(vb, row.name || prettyModel(row.who), row.email);

/** The agent that asked an answered question. */
export const askerName = (vb: ChatBridge, line: ChatMessage) =>
  agentName(vb, {
    name: line.agent_name,
    who: line.via || "claude",
    email: line.author,
  });

/** "Visto por Ana, Bia e claude de Caio", or "" when nobody read it. */
export function seenText(vb: ChatBridge, footer: MessageFooter | undefined) {
  const names = (footer?.readers ?? []).map(({ receipt }) =>
    receipt.person ? vb.name(receipt.email) : agentName(vb, receipt),
  );
  return names.length
    ? vb.t("Visto por {names}", { names: listText(names, vb.locale) })
    : "";
}
function listText(names: string[], locale: string | undefined) {
  try {
    return new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
