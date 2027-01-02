<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import { chatActions, chatBridge, galleryPage, noop } from "./fixture";
  import { NAMES, busyMorning, withThreadCard } from "./systemLines";
  // A morning of a busy room for screenshots and design review (`dev/gallery.html?probe=system-lines&theme=dark&lang=en`):
  // a person's message, an agent that starts listening, eight reminders of three people between 08:00 and 10:00 with
  // the agents they woke, a colleague's message, a reminder that an agent answered, and one more reminder alone.
  const page = galleryPage();
  // `&card`: the last reminder's thread card and its file.
  const morning = busyMorning(page.language);
  const room = page.params.has("card") ? withThreadCard(morning) : morning;
  const vb = chatBridge(page, NAMES);
  const actions = chatActions();
</script>

<main class="mx-auto flex min-h-dvh max-w-3xl flex-col bg-background">
  <Chat
    {room}
    thread="main"
    list={room.messages.filter((message) => message.thread === "main")}
    {vb}
    {actions}
    onloadolder={noop}
    rum={false}
  />
</main>
