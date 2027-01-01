import type { ChatBridge } from "../../../app/chatTypes";
import { agentMark } from "../../../lib/components/agent";
import {
  agentOf,
  agentOfPerson,
  footerFaces,
  isBotOwner,
  prettyModel,
  type MessageFooter,
  type MessageStatus,
} from "../model";

export type AgentRow = {
  name?: string | null;
  who: string;
  kind?: string | null;
  email: string;
};
export type Reader = MessageFooter["readers"][number];

const agentLabel = (row: AgentRow) => row.name || prettyModel(row.who);
/** An agent with its person, as its messages sign: "claude-3 de Ana" (its @name here), or the model on older rows. */
export const who = (vb: ChatBridge, row: AgentRow) =>
  agentOfPerson(vb, agentLabel(row), row.email);
export const turnOnLabel = (vb: ChatBridge, { ack }: MessageStatus) =>
  vb.t("Ligar {agent}", { agent: agentLabel(ack) });

/** An agent's name as its parts, in the language's order ("claude-3 de Ana", "Ana's claude-3"): the app's
 *  "{via} de {who}" with the agent cut out, so the person's part can be muted. */
export function nameParts(vb: ChatBridge, row: AgentRow) {
  const agent = agentLabel(row);
  // A bot has no person part (agentOfPerson).
  if (isBotOwner(row.email)) return { before: "", agent, after: "" };
  const [before = "", after = ""] = vb
    .t("{via} de {who}", { via: "\u0000", who: vb.name(row.email) })
    .split("\u0000");
  return { before, agent, after };
}

const ofKind = (footer: MessageFooter, kind: MessageStatus["kind"]) =>
  footer.statuses.filter((status) => status.kind === kind);
const doingOf = (footer: MessageFooter) => ofKind(footer, "doing");
export const statusKey = ({ ack, on }: MessageStatus) =>
  `${agentOf(ack)}|${ack.email}|${on?.id ?? 0}`;

/** What the working line says it does, without the name of the thread or the task. */
function workWords(
  vb: ChatBridge,
  doing: readonly MessageStatus[],
  { epic, task }: NonNullable<MessageStatus["work"]>,
) {
  const alone = doing.length === 1,
    nth = alone ? doing[0]?.on?.nth : undefined;
  if (epic) return vb.t(alone ? "está trabalhando em" : "estão trabalhando em");
  if (nth)
    return `${vb.t("está fazendo a {n}ª mensagem", { n: nth })}${task ? ":" : ""}`;
  if (task) return vb.t(alone ? "está fazendo:" : "estão fazendo:");
  if (doing.every(({ work }) => work?.elsewhere))
    return vb.t(alone ? "está trabalhando nisso" : "estão trabalhando nisso");
  return vb.t(alone ? "está fazendo isso" : "estão fazendo isso");
}
/** What the working line says, on one line: one agent by its name; more are a number, their names are in the list. */
function workLine(vb: ChatBridge, footer: MessageFooter) {
  const doing = doingOf(footer),
    [one] = doing;
  if (!one) return null;
  const alone = doing.length === 1,
    shared = doing.every(({ work }) => work?.epic?.id === one.work?.epic?.id),
    epic = shared ? one.work?.epic : undefined,
    task = epic ? undefined : one.work?.task,
    name = alone ? who(vb, one.ack) : vb.t("{n} agentes", { n: doing.length }),
    says = workWords(vb, doing, { ...one.work, epic, task });
  return {
    who: name,
    mark: agentMark(one.ack.kind || one.ack.who),
    says,
    epic,
    task,
    ts: alone && !epic && !task ? one.ack.ts : 0,
    title: [name, says, epic?.title ?? task?.title].filter(Boolean).join(" "),
  };
}
export type WorkLine = NonNullable<ReturnType<typeof workLine>>;

export const pausedText = (vb: ChatBridge, { ack }: MessageStatus) =>
  vb.t("{who} está em pausa", { who: who(vb, ack) });
export const waitingText = (vb: ChatBridge, { owners }: MessageStatus) =>
  vb.t("aguardando {who}", { who: owners.map(vb.name).join(", ") });
export const stoppedText = (vb: ChatBridge, { ack }: MessageStatus) =>
  vb.t("{who} parou", { who: who(vb, ack) });
/** " · 2ª mensagem": which message of the run, when the line is not under it. */
export const onText = (vb: ChatBridge, { on }: MessageStatus) =>
  on ? ` · ${vb.t("{n}ª mensagem", { n: on.nth })}` : "";
export const doingText = (vb: ChatBridge, { on }: MessageStatus) =>
  on ? vb.t("fazendo a {n}ª", { n: on.nth }) : vb.t("fazendo");
export const taskPlace = (vb: ChatBridge, { k, n }: { k: number; n: number }) =>
  vb.t("{i} de {n}", { i: k, n });

/** The lines of a footer, and its faces: the readers and the agents that looked and passed, one face each. Two or more
 *  at work: their faces too, so the list that names them opens. */
export function footerLines(vb: ChatBridge, footer: MessageFooter) {
  return {
    work: workLine(vb, footer),
    paused: ofKind(footer, "blocked"),
    others: footer.statuses.filter(
      ({ kind }) => kind !== "doing" && kind !== "blocked",
    ),
    faces: footerFaces(footer, doingOf(footer).length > 1),
  };
}

/** The list's two groups, people first. An agent at work on a message of this run has its own row. */
export function seenGroups(footer: MessageFooter) {
  const doing = doingOf(footer);
  const works = ({ receipt }: Reader) =>
    doing.some(
      ({ ack }) =>
        agentOf(ack) === agentOf(receipt) && ack.email === receipt.email,
    );
  return {
    people: footer.readers.filter(({ receipt }) => receipt.person),
    agents: footer.readers.filter(
      (reader) => !reader.receipt.person && !works(reader),
    ),
    doing,
    passed: footer.passed,
  };
}
export const readerKey = ({ receipt }: Reader) =>
  `${agentOf(receipt)}|${receipt.email}`;

/** Whether a reader read it, or how far in the run. */
export function readState(vb: ChatBridge, { read, upTo, receipt }: Reader) {
  if (read) return vb.t("leu");
  if (upTo === 1) return vb.t("leu só a 1ª");
  if (upTo) return vb.t("leu até a {n}ª", { n: upTo });
  return vb.t(receipt.person ? "leu em parte" : "recebeu");
}
/** A reader's name: a person's own ("Ana"), an agent's with its person ("claude-3 de Ana"). */
const readerName = (vb: ChatBridge, { receipt }: Reader) =>
  receipt.person ? vb.name(receipt.email) : who(vb, receipt);

function listed(names: string[], locale: string | undefined) {
  try {
    return new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
/** "Visto por Ana, Bia e Claude de Ana": who read it, people first (the model's order), in the app's language. The
 *  stack's accessible name (a screen reader hears the names); the list's title is only "Visto por", its rows name them. */
export function seenLabel(vb: ChatBridge, { readers }: MessageFooter) {
  const read = readers.filter((reader) => reader.read),
    names = read.map((reader) => readerName(vb, reader)),
    counts = { n: read.length, m: readers.length };
  const by = names.length
    ? vb.t("Visto por {names}", { names: listed(names, vb.locale) })
    : "";
  const count = () => {
    if (!readers.length) return vb.t("Agents que olharam");
    return read.length === readers.length
      ? vb.t("visto por {n}", { n: counts.n })
      : vb.t("visto por {n} de {m}", counts);
  };
  const partial = readers
    .filter(({ upTo }) => upTo)
    .map((reader) => `${readerName(vb, reader)} ${readState(vb, reader)}`);
  const all = by && read.length === readers.length;
  return [...(by ? [by] : []), ...(all ? [] : [count()]), ...partial].join(
    " · ",
  );
}
