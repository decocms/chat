<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import { createApplicationCopy } from "../../features/application/copy";
  import type { Message, Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  // An agent that posts three questions in a row, each with its choices, then a plain line, then two plain lines of a
  // colleague (deco.chat acd72dc6, Pamela: the rows touched or covered each other). `dev/gallery.html?probe=choices-run&theme=dark`.
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const today = new Date();
  const at = (m: number) => new Date(today).setHours(10, m, 0, 0) as number;
  const NAMES: Record<string, string> = {
    "ana@example.test": "Ana",
    "bruno@example.test": "Bruno",
  };
  let id = 100;
  const msg = (m: number, extra: Partial<Message>): Message => ({
    id: ++id,
    thread: "main",
    author: "ana@example.test",
    text: "",
    ts: at(m),
    ...extra,
  });
  const agent = (m: number, text: string, options?: string[]) =>
    msg(m, {
      kind: "agent",
      agent_name: "claude",
      via: "claude",
      text,
      ...(options ? { choices: JSON.stringify({ options }) } : {}),
    });
  const messages: Message[] = [
    msg(0, {
      author: "bruno@example.test",
      text: "Bom dia! Pode revisar a página de preços?",
    }),
    agent(1, "Qual plano fica em destaque?", ["Pro", "Time", "Empresa"]),
    agent(1, "E o período padrão?", ["Mensal", "Anual"]),
    agent(1, "Mostro o preço com imposto?", ["Sim", "Não"]),
    agent(2, "Depois disso eu publico a página."),
    msg(3, { author: "bruno@example.test", text: "Vou ver agora." }),
    msg(3, { author: "bruno@example.test", text: "Já respondo." }),
    // With a reaction row: the row's own mt-2 is the gap, no pb-2 on top of it.
    {
      ...agent(4, "Qual cor no botão de assinar?", ["Verde", "Azul"]),
      reactions: { "👍": ["bruno@example.test"] },
    },
    agent(4, "Uso a fonte do site?", ["Sim", "Não"]),
    // A card ends the body too.
    {
      ...agent(5, "Resumo da página"),
      card: JSON.stringify({
        root: "c",
        elements: {
          c: {
            type: "Card",
            props: { title: "Página de preços" },
            children: ["f"],
          },
          f: { type: "Fields", children: ["x"] },
          x: { type: "Field", props: { label: "Plano", value: "Pro" } },
        },
      }),
    },
    agent(5, "Publico assim que você aprovar."),
  ];
  const room: Room = {
    id: "fixture",
    me: "ana@example.test",
    book: { title: "Sala de teste", owner: "ana@example.test" },
    members: Object.keys(NAMES),
    online: [],
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    acks: [],
    receipts: [],
  } as unknown as Room;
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
