<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import { chatActions, chatBridge, galleryPage, noop } from "./fixture";
  import { NAMES, resumeRoom } from "./resume";
  // "Pedir de novo" (deco.chat thread 3a2c316c) for screenshots and design review
  // (`dev/gallery.html?probe=resume&state=ask&theme=dark&lang=en`). Leo asked his agent twice; it answered the first
  // request and went quiet on the second 25 minutes ago. `state`: ask (the button), off (his agent is off here:
  // "Ligar claude"), doing (he asked again a minute ago) or unanswered (two tries, no answer).
  const page = galleryPage();
  const state = page.params.get("state") ?? "ask";
  const now = Date.now();
  const room = resumeRoom(state, now, page.t);
  const vb = chatBridge(
    page,
    NAMES,
    (ts) => `${Math.max(1, Math.round((now - ts) / 60_000))} min`,
  );
  const actions = chatActions({
    agentSwitch: { off: () => state === "off", turnOn: noop },
  });
</script>

<main class="mx-auto flex min-h-dvh max-w-3xl flex-col bg-background">
  <Chat
    {room}
    thread="main"
    list={room.messages}
    {vb}
    {actions}
    onloadolder={noop}
    rum={false}
  />
</main>
