<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import { NAMES, choicesRoom } from "./choicesRun";
  import { chatActions, chatBridge, galleryPage, noop } from "./fixture";
  // An agent that posts three questions in a row, each with its choices, then a plain line, then two plain lines of a
  // colleague (deco.chat acd72dc6, Pamela: the rows touched or covered each other). `dev/gallery.html?probe=choices-run&theme=dark`.
  const page = galleryPage();
  const room = choicesRoom();
  const vb = chatBridge(page, NAMES);
  const actions = chatActions();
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
