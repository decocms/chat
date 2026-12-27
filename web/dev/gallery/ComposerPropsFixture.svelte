<script lang="ts">
  import type { Message, Room } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import Composer from "../../features/composer/Composer.svelte";
  import { createComposerDrafts } from "../../features/composer/drafts";
  import type { ComposerProps } from "../../features/composer/types";
  // The real composer, with a request of your Claude and a message for you. A room gives the composer its props again at
  // each update, also when nothing in them changed: `window.composerProps.again()` does that. scripts/design-system-browser.ts
  // proves that this alone ends nothing in the slot (`dev/gallery.html?probe=composer-props`).
  const me = "ana@example.test";
  const ask = {
    id: 1,
    thread: "main",
    author: me,
    kind: "agent",
    ts: Date.now(),
    text: "⏸ Seu Claude pede permissão: **Bash** · Publicar a página",
    choices: JSON.stringify({ options: ["Aprovar", "Negar"] }),
    files: [],
    poll: null,
  } as unknown as Message;
  const room = (messages: Message[]) =>
    ({
      id: "sala",
      me,
      members: [me],
      messages,
      names: {},
      epics: [],
      acks: [],
      book: { id: "sala", title: "Site novo" },
    }) as unknown as Room;
  const vb = {
    t: (text: string, vars: Record<string, string | number> = {}) =>
      text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key])),
    name: (email: string) => email,
    avatarVersion: () => null,
    ago: () => "",
    hhmm: () => "",
    waiting: () => false,
  } as unknown as ChatBridge;
  const sent: string[] = [];
  const asking = new URL(location.href).searchParams.get("ask") !== "0";
  const make = (): ComposerProps => ({
    room: room(asking ? [ask] : []),
    thread: "main",
    vb,
    drafts,
    navigate: () => {},
    showAsk: () => {},
    upload: () => new Promise(() => {}),
    speechFactory: null,
    mediaFactory: null,
    request: async (command) => {
      sent.push(command.t);
      return { ok: false, error: "failed" };
    },
    waits: asking
      ? []
      : [{ ref: "m5", thread: "main", text: "revisa?", author: "caio@x.test" }],
    hideWait: () => ({ settle: () => {} }),
    resolveWait: async (ref) => {
      sent.push(ref);
      return true;
    },
  });
  const drafts = createComposerDrafts();
  let props = $state.raw(make());
  Object.assign(window, {
    composerProps: { again: () => (props = make()), sent },
  });
</script>

<main class="flex min-h-screen flex-col justify-end bg-background">
  <Composer {...props} />
</main>
