import type { Ack, Message, Room } from "../../../shared/room";

export const NAMES: Record<string, string> = {
  "gimenes@test": "Gimenes",
  "gadr90@test": "gadr90",
  "guilherme@test": "Guilherme",
};

const LOOP =
  "Leia as threads abertas, feche o que já foi entregue e poste um resumo de 3 linhas do que travou.";

/** A builder of the messages of today. */
function writer(language: "en" | "pt") {
  const today = new Date();
  const at = (h: number, m: number) =>
    new Date(today).setHours(h, m, 0, 0) as number;
  let id = 100;
  const msg = (h: number, m: number, extra: Partial<Message>): Message => ({
    id: ++id,
    thread: "main",
    author: "ai",
    text: "",
    ts: at(h, m),
    ...extra,
  });
  /** A deploy banner as the agent rules ask (shared/agentRules.ts): a card titled "🚀 No ar · …", one Field per change,
   *  and a LinkButton to the commit. */
  const deploy = (h: number, m: number, title: string, sha: string) =>
    msg(h, m, {
      author: "guilherme@test",
      kind: "agent",
      agent_name: "claude",
      via: "claude",
      text: title,
      card: JSON.stringify({
        root: "c",
        elements: {
          c: { type: "Card", props: { title }, children: ["f", "a"] },
          f: { type: "Fields", children: ["x"] },
          x: {
            type: "Field",
            props: { label: "Chat", value: "Linhas de sistema juntas" },
          },
          a: { type: "Actions", children: ["l"] },
          l: {
            type: "LinkButton",
            props: {
              label: sha,
              url: `https://github.com/decocms/chat/commit/${sha}`,
            },
          },
        },
      }),
    });
  const reminder = (
    h: number,
    m: number,
    name: string,
    owner: string,
    body: string,
  ) =>
    msg(h, m, {
      tag: "reminder",
      text: `⏰ **${name}** · ${language === "en" ? "reminder from" : "lembrete de"} ${owner}\n\n${body}`,
    });
  /** A question of your Claude (claude-plugin hooks) and your answer to it: answered, it folds with the system lines. */
  const asked = (
    h: number,
    m: number,
    text: string,
    options: string[],
    reply: string,
  ) => {
    const question = msg(h, m, {
      author: "gimenes@test",
      kind: "agent",
      agent_name: "claude",
      via: "claude",
      text,
      choices: JSON.stringify({ options }),
    });
    return [
      question,
      msg(h, m + 1, {
        author: "gimenes@test",
        text: reply,
        reply_to: question.id,
      }),
    ];
  };
  return { at, msg, deploy, reminder, asked };
}

/** The room of the page: a busy morning. */
export function busyMorning(language: "en" | "pt"): Room {
  const { at, msg, deploy, reminder, asked } = writer(language);
  const messages: Message[] = [
    msg(7, 42, {
      author: "gimenes@test",
      text: "Bom dia! Hoje quero fechar o fluxo de convite e olhar o custo do roteador.",
    }),
    msg(7, 45, {
      tag: "presence",
      text: "＠claude de Gimenes começou a ouvir.",
    }),
    reminder(8, 0, "loop-operacional-3h", "Gimenes", LOOP),
    reminder(
      8,
      0,
      "produto-diario",
      "gadr90",
      "Liste o que mudou no produto ontem.",
    ),
    reminder(8, 30, "loop-operacional-3h", "Gimenes", LOOP),
    deploy(8, 45, "🚀 No ar · c4797589 (1.10.128)", "c4797589"),
    ...asked(
      8,
      50,
      "⏸ Seu Claude pede permissão · **Bash**\nRodar `bun run check`?",
      ["Aprovar", "Negar"],
      "Aprovar",
    ),
    reminder(
      9,
      0,
      "custo-e-uso",
      "Guilherme",
      "Veja o gasto de IA de ontem (ai_spend) e poste os 3 maiores custos.",
    ),
    reminder(
      9,
      0,
      "roteador-diario",
      "Guilherme",
      "Rode o bench do roteador e compare com ontem.",
    ),
    reminder(9, 0, "loop-operacional-3h", "Gimenes", LOOP),
    reminder(9, 30, "loop-operacional-3h", "Gimenes", LOOP),
    deploy(9, 40, "🚀 No ar · 7804720f (1.10.129)", "7804720f"),
    ...asked(
      9,
      45,
      "❓ Seu Claude pergunta · **Cupom**\nQual vai ser o código do cupom?",
      ["BLACK25", "BF2026"],
      "BLACK25",
    ),
    reminder(10, 0, "loop-operacional-3h", "Gimenes", LOOP),
    msg(10, 14, {
      author: "guilherme@test",
      text: "Alguém viu o custo de ontem?",
    }),
    reminder(
      11,
      0,
      "custo-e-uso",
      "Guilherme",
      "Veja o gasto de IA de ontem (ai_spend) e poste os 3 maiores custos.",
    ),
  ];
  const answered = messages.at(-1)!;
  messages.push(
    msg(11, 2, {
      author: "guilherme@test",
      kind: "agent",
      agent_name: "codex",
      via: "codex",
      reply_to: answered.id,
      text: "Custo de ontem: **US$ 41,20**. Os 3 maiores: roteador (US$ 18), resumos (US$ 9), busca (US$ 6).",
    }),
    reminder(12, 0, "loop-operacional-3h", "Gimenes", LOOP),
  );
  const byName = (name: string, h: number, m: number) =>
    messages.find((x) => x.ts === at(h, m) && x.text.includes(`**${name}**`))!
      .id;
  const ack = (
    msg_id: number,
    email: string,
    name: string,
    kind: string,
    status: string,
    ts: number,
  ): Ack => ({ msg_id, email, who: kind, name, kind, status, ts });
  const acks: Ack[] = [
    ack(
      byName("loop-operacional-3h", 8, 0),
      "gimenes@test",
      "claude",
      "claude",
      "done",
      at(8, 4),
    ),
    ack(
      byName("produto-diario", 8, 0),
      "gadr90@test",
      "claude",
      "claude",
      "done",
      at(8, 6),
    ),
    ack(
      byName("loop-operacional-3h", 8, 30),
      "gimenes@test",
      "claude",
      "claude",
      "idle",
      at(8, 31),
    ),
    ack(
      byName("custo-e-uso", 9, 0),
      "guilherme@test",
      "codex",
      "codex",
      "done",
      at(9, 3),
    ),
    ack(
      byName("roteador-diario", 9, 0),
      "guilherme@test",
      "reviewer",
      "claude",
      "idle",
      at(9, 1),
    ),
    ack(
      byName("loop-operacional-3h", 10, 0),
      "gimenes@test",
      "claude",
      "claude",
      "done",
      at(10, 2),
    ),
    ack(answered.id, "guilherme@test", "codex", "codex", "done", at(11, 2)),
  ];
  const last = messages.at(-1)!.id;
  return {
    id: "fixture",
    me: "gimenes@test",
    book: { title: "deco.chat", owner: "gimenes@test" },
    members: Object.keys(NAMES),
    online: [],
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    acks,
    receipts: [
      {
        email: "gimenes@test",
        who: "claude",
        name: "claude",
        kind: "claude",
        read: last,
        delivered: last,
      },
      {
        email: "gadr90@test",
        who: "claude",
        name: "claude",
        kind: "claude",
        read: byName("loop-operacional-3h", 10, 0),
        delivered: last,
      },
      {
        email: "guilherme@test",
        who: "Guilherme",
        person: true,
        read: last,
        delivered: last,
      },
      {
        email: "gadr90@test",
        who: "gadr90",
        person: true,
        read: byName("loop-operacional-3h", 9, 30),
        delivered: last,
      },
    ],
  } as Room;
}

/** `&card`: the last reminder started a thread that wrote a file, as a daily reminder's does (Gui #13281): its card and
 *  the file under it. */
export function withThreadCard(room: Room): Room {
  const from = room.messages.at(-1)!,
    ts = from.ts + 60_000;
  const line = (id: number, extra: Partial<Message>): Message => ({
    id,
    thread: "morning",
    author: "ai",
    text: "Feito.",
    ts,
    ...extra,
  });
  const task = (id: number) => ({
    id: `t${id}`,
    title: `Tarefa ${id}`,
    done: true,
    status: "done",
    epic_id: "morning",
  });
  return {
    ...room,
    messages: [
      ...room.messages,
      line(900, {}),
      line(901, {
        files: [
          {
            id: "f1",
            name: "apps/morning-deco-2027-01-02.html",
            type: "text/html",
            size: 2048,
            author: "ai",
            ts,
          },
        ],
      }),
      line(902, {}),
    ],
    epics: [
      {
        id: "morning",
        title: "Morning Deco 02/01",
        tasks: [task(1), task(2), task(3)],
        owner: "guilherme@test",
        from_msg: from.id,
      },
    ],
  } as Room;
}
