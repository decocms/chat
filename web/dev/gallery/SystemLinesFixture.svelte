<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import { createApplicationCopy } from "../../features/application/copy";
  import type { Ack, Message, Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  // A morning of a busy room for screenshots and design review (`dev/gallery.html?probe=system-lines&theme=dark&lang=en`):
  // a person's message, an agent that starts listening, eight reminders of three people between 08:00 and 10:00 with
  // the agents they woke, a colleague's message, a reminder that an agent answered, and one more reminder alone.
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const today = new Date();
  const at = (h: number, m: number) =>
    new Date(today).setHours(h, m, 0, 0) as number;
  const NAMES: Record<string, string> = {
    "gimenes@test": "Gimenes",
    "gadr90@test": "gadr90",
    "guilherme@test": "Guilherme",
  };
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
  const LOOP =
    "Leia as threads abertas, feche o que já foi entregue e poste um resumo de 3 linhas do que travou.";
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
  const room: Room = {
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
  const vb: ChatBridge = {
    t,
    name: (email) => NAMES[email] ?? email.split("@")[0]!,
    locale: language === "en" ? "en-US" : "pt-BR",
    avatarVersion: () => null,
    ago: () => "5 min",
    hhmm: (ts) =>
      new Date(ts).toLocaleTimeString(language === "en" ? "en-US" : "pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
  };
  const actions = {
    request: async () => ({ ok: true }),
    draftReply: () => {},
    reply: () => {},
    navigate: () => {},
    showAsk: () => {},
    openFile: () => {},
  } as unknown as ChatActions;
</script>

<main class="mx-auto flex min-h-dvh max-w-3xl flex-col bg-background">
  <Chat
    {room}
    thread="main"
    list={messages}
    {vb}
    {actions}
    onloadolder={() => {}}
    rum={false}
  />
</main>
