<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import { createApplicationCopy } from "../../features/application/copy";
  import type { Ack, Message, Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  // "Pedir de novo" (deco.chat thread 3a2c316c) for screenshots and design review
  // (`dev/gallery.html?probe=resume&state=ask&theme=dark&lang=en`). Leo asked his agent twice; it answered the first
  // request and went quiet on the second 25 minutes ago. `state`: ask (the button), off (his agent is off here:
  // "Ligar claude"), doing (he asked again a minute ago) or unanswered (two tries, no answer).
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  const state = params.get("state") ?? "ask";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const now = Date.now();
  const ago = (minutes: number) => now - minutes * 60_000;
  const NAMES: Record<string, string> = {
    "leo@test": "Leo",
    "caio@test": "Caio",
  };
  const AGENT = "a_fixture_claude";
  let id = 100;
  const msg = (minutes: number, extra: Partial<Message>): Message => ({
    id: ++id,
    thread: "main",
    author: "leo@test",
    text: "",
    ts: ago(minutes),
    ...extra,
  });
  const first = msg(40, {
    text: "@leo-claude troca os 6 ícones do onboarding pelos do Figma novo e posta o antes/depois aqui",
  });
  const reply = msg(33, {
    kind: "agent",
    agent_name: "claude",
    agent_id: AGENT,
    via: "claude",
    reply_to: first.id,
    text: "Troquei 3 de 6 (início, salas, convite). Sigo com os outros 3.",
  });
  const request = msg(26, {
    text: "@leo-claude e o ícone de agents usa o cubo, não o robô",
  });
  const tryAt = (minutes: number) =>
    msg(minutes, {
      reply_to: request.id,
      text: t("@{agent} retoma isto?", { agent: "leo-claude" }),
    });
  const tries =
    state === "doing"
      ? [tryAt(1)]
      : state === "unanswered"
        ? [tryAt(16), tryAt(10)]
        : [];
  const messages: Message[] = [first, reply, request, ...tries];
  const ack = (msg_id: number, status: string, ts: number): Ack => ({
    msg_id,
    email: "leo@test",
    who: "claude",
    name: "claude",
    kind: "claude",
    agent_id: AGENT,
    status,
    ts,
  });
  const last = messages.at(-1)!.id;
  const room: Room = {
    id: "fixture",
    me: "leo@test",
    book: { title: "Design", owner: "leo@test" },
    members: Object.keys(NAMES),
    online: [],
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    handles: { "leo@test": "leo" },
    acks: [ack(first.id, "done", ago(33)), ack(request.id, "doing", ago(25))],
    receipts: [
      {
        email: "leo@test",
        who: "claude",
        name: "claude",
        kind: "claude",
        read: last,
        delivered: last,
      },
      {
        email: "caio@test",
        who: "Caio",
        person: true,
        read: last,
        delivered: last,
      },
    ],
  } as Room;
  const vb: ChatBridge = {
    t,
    name: (email) => NAMES[email] ?? email.split("@")[0]!,
    locale: language === "en" ? "en-US" : "pt-BR",
    avatarVersion: () => null,
    ago: (ts) => `${Math.max(1, Math.round((now - ts) / 60_000))} min`,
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
    agentSwitch: { off: () => state === "off", turnOn: () => {} },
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
