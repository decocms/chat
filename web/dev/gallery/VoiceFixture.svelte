<script lang="ts" module>
  /** A microphone that needs no permission: a tone that rises and falls as words do. */
  let context: AudioContext | undefined;
  async function voice() {
    context ??= new AudioContext();
    await context.resume();
    const rate = context.sampleRate,
      sound = context.createBuffer(1, rate * 10, rate),
      data = sound.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate,
        syllable = Math.abs(Math.sin(t * 9)) ** 1.5,
        phrase = 0.15 + 0.85 * Math.abs(Math.sin(t * 1.3)),
        quiet = t % 3.1 > 2.5 ? 0.01 : 1;
      data[i] =
        Math.sin(t * 2 * Math.PI * 190) * 0.4 * syllable * phrase * quiet;
    }
    const source = context.createBufferSource(),
      out = context.createMediaStreamDestination();
    source.buffer = sound;
    source.loop = true;
    source.connect(out);
    source.start();
    return out.stream;
  }
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: voice },
  });
</script>

<script lang="ts">
  import type { Room } from "../../../shared/room";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import { createApplicationCopy } from "../../features/application/copy";
  import Chat from "../../features/chat/Chat.svelte";
  import Composer from "../../features/composer/Composer.svelte";
  import { createComposerDrafts } from "../../features/composer/drafts";
  // Voice messages in the real chat, in each state, over the real composer with a microphone of the page
  // (`dev/gallery.html?probe=voice&theme=dark&lang=en`). The messages have no sound here: a play says that it failed,
  // unless the server of the page answers `/api/books/sala/files/<id>`.
  const params = new URL(location.href).searchParams,
    language = params.get("lang") === "en" ? "en" : "pt",
    locale = language === "en" ? "en-US" : "pt-BR";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const me = "ana@example.test",
    marina = "marina@example.test",
    today = new Date();
  const vb: ChatBridge = {
    t: createApplicationCopy(language),
    name: (email) => (email === me ? "Ana" : "Marina"),
    locale,
    avatarVersion: () => null,
    ago: () => "5 min",
    hhmm: (ts) =>
      new Date(ts).toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
  };
  /** Words with pauses, from quiet to `loud`. */
  const words = (loud: number, count = 64) =>
    Array.from({ length: count }, (_, i) =>
      i % 17 > 14
        ? 5
        : Math.round(
            5 +
              (loud - 5) *
                Math.abs(Math.sin(i * 1.9)) *
                (0.5 + 0.5 * Math.abs(Math.sin(i / 7))),
          ),
    );
  /** The means of a long message: almost the same. */
  const long = Array.from({ length: 64 }, (_, i) =>
    Math.round(72 + 4 * Math.sin(i * 2.3) + 2 * Math.sin(i / 5)),
  );
  const said =
    "Testei a gravação no celular. A onda responde logo quando eu falo, e depois dá para ouvir antes de enviar. Se estiver tudo certo, a gente mostra para o time na segunda, com o áudio longo que a Bia gravou.";
  let id = 100;
  const spoken = (
    author: string,
    ms: number,
    wave: number[],
    text = "",
    outgoing?: Partial<NonNullable<ChatMessage["outgoing"]>>,
  ): ChatMessage => {
    const file = {
      id: `voice-${++id}`,
      name: "voz.m4a",
      type: "audio/mp4",
      size: 1000,
      voice: { ms, wave },
    };
    return {
      id,
      thread: "main",
      author,
      text,
      ts: new Date(today).setHours(14, id - 100, 0, 0),
      files: [file],
      ...(outgoing
        ? {
            outgoing: {
              clientId: file.id,
              baseline: 105,
              status: "sending",
              ...outgoing,
            },
          }
        : {}),
    } as unknown as ChatMessage;
  };
  const messages = [
    spoken(marina, 10_000, words(90), said),
    spoken(me, 6000, words(35), "Boa!"),
    spoken(marina, 277_000, long, said),
    spoken(marina, 2000, words(85, 20)),
    spoken(me, 9000, words(80), "", { transcribing: true }),
    spoken(me, 4000, words(75, 40), "", { status: "failed", error: "offline" }),
  ];
  const room = {
    id: "sala",
    me,
    book: { id: "sala", title: "Site novo", owner: me },
    members: [me, marina],
    online: [],
    names: {},
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    acks: [],
    receipts: [],
  } as unknown as Room;
  const actions = {
    request: async () => ({ ok: true }),
    draftReply: () => {},
    reply: () => {},
    navigate: () => {},
    openFile: () => {},
  } as unknown as ChatActions;
  const drafts = createComposerDrafts();
</script>

<div class="bg-background">
  <main class="mx-auto flex min-h-dvh max-w-3xl flex-col">
    <Chat
      {room}
      thread="main"
      list={messages}
      {vb}
      {actions}
      onloadolder={() => {}}
      rum={false}
    />
    <Composer
      {room}
      thread="main"
      {vb}
      {drafts}
      navigate={() => {}}
      upload={() => new Promise(() => {})}
      speechFactory={null}
      request={async () => ({ ok: false, error: "failed" })}
    />
  </main>
</div>
