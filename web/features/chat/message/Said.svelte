<script lang="ts">
  import MessageEditor from "../MessageEditor.svelte";
  import type { MessageView } from "./message.svelte";
  import Spoken from "./Spoken.svelte";
  import type { MessageProps } from "./types";
  import Typing from "./Typing.svelte";
  import Words from "./Words.svelte";
  /** The text of a message in each of its states: deleted, recorded, on its way, edited in place, or as it is. */
  let {
    view,
    message,
    room,
    actions,
    vb,
    typing,
    liveApps,
  }: Pick<
    MessageProps,
    "message" | "room" | "actions" | "vb" | "typing" | "liveApps"
  > & { view: MessageView } = $props();
  /** An answer on its way: no text yet. */
  function thinks() {
    if (message.text) return false;
    return typing ? true : message.author === "ai" && !message.poll;
  }
</script>

{#if message.deleted}<p
    data-message-deleted
    class="m-0 text-muted-foreground italic"
  >
    {vb.t("Mensagem apagada")}
  </p>{:else if view.spoken?.voice}<Spoken
    file={view.spoken}
    voice={view.spoken.voice}
    editing={view.editing}
    {message}
    {room}
    {actions}
    {vb}
  />{:else if thinks()}<Typing
    messageId={message.id}
    {typing}
    {vb}
  />{:else if view.editing}<MessageEditor
    {message}
    {actions}
    {vb}
    {room}
  />{:else if message.text}<Words
    brief={view.brief}
    appParts={view.appParts}
    {liveApps}
    {message}
    {room}
    {actions}
    {vb}
  />{/if}
