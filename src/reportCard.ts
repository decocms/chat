// The cards that people's feedback ("Mandar feedback", src/feedback.ts) and agents' report_issue (src/agent.ts) show in
// the team's room (Gimenes, deco.chat b1e9be13fb69 thread b4b2017f, msg 11534: a card, not a discreet line). The
// message's text is the card's title, so the app draws the card alone (Message.svelte echoesCard).
import { cardOf, type Card } from "../shared/card";

export type ReportCard = { text: string; card: Card };

const ISSUE_TITLES: Record<string, string> = {
  missed_message: "🙈 Mensagem perdida",
  tool_failed: "🔧 Ferramenta falhou",
  wrong_result: "❌ Resultado errado",
};

type El = {
  type: string;
  props: Record<string, unknown>;
  children?: string[];
};

/** A card's text block takes 2,000 characters (shared/card.ts): longer text goes in several, cut by code point. */
const TEXT_MAX = 1000;
function build(
  room: string,
  title: string,
  subtitle: string,
  body: string,
  fields: [label: string, value: string][],
  link?: { label: string; url: string },
): ReportCard {
  const elements: Record<string, El> = {};
  const children: string[] = [];
  const add = (id: string, el: El) => {
    elements[id] = el;
    children.push(id);
  };
  const chars = Array.from(body);
  for (let at = 0; at < chars.length; at += TEXT_MAX) {
    const content = chars.slice(at, at + TEXT_MAX).join("");
    add(`t${at}`, { type: "Text", props: { content } });
  }
  const shown = fields.filter(([, value]) => value);
  if (shown.length) {
    add("f", {
      type: "Fields",
      props: {},
      children: shown.map((_, i) => `f${i}`),
    });
    shown.forEach(([label, value], i) => {
      elements[`f${i}`] = {
        type: "Field",
        props: { label, value: value.slice(0, 200) },
      };
    });
  }
  if (link) add("l", { type: "LinkButton", props: link });
  elements.c = {
    type: "Card",
    props: { title, subtitle: subtitle.slice(0, 200) },
    children,
  };
  return { text: title, card: cardOf({ root: "c", elements }, room) };
}

/** An agent's report_issue. `messageId`: the message it is about, only when that message is in `room`. */
export const issueCard = (
  room: string,
  a: {
    kind: string;
    what: string;
    who: string;
    model: string;
    client: string;
    messageId?: number;
  },
) =>
  build(
    room,
    ISSUE_TITLES[a.kind] ?? "⚠️ Problema de um agent",
    `agent de ${a.who}`,
    a.what,
    [
      ["Modelo", a.model],
      ["App", a.client === a.model ? "" : a.client],
    ],
    a.messageId
      ? { label: "Ver a mensagem", url: `#m${a.messageId}` }
      : undefined,
  );

/** A person's feedback: its kind, who sent it, the whole text and where it came from. */
export const feedbackCard = (
  room: string,
  a: {
    title: string;
    who: string;
    text: string;
    system: string;
    version: string;
    page: string;
  },
) =>
  build(room, a.title, a.who, a.text /* raw-text: the dialog's input */, [
    ["Sistema", a.system],
    ["Versão", a.version],
    ["Página", a.page],
  ]);
