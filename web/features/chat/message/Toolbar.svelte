<script lang="ts">
  import MessageActions from "../MessageActions.svelte";
  import type { MessageView } from "./message.svelte";
  import type { MessageScene } from "./types";
  /** The message's actions, mounted on the first hover or focus; before that, one button for the keyboard. */
  let {
    view,
    message,
    room,
    actions,
    vb,
  }: MessageScene & { view: MessageView } = $props();
  const { toolbar } = view;
  const thread = $derived(view.thread);
</script>

{#if toolbar.shown}<MessageActions
    sheet={toolbar.sheet}
    setSheet={toolbar.setSheet}
    canReact={view.reactable}
    me={room.me}
    {message}
    roomId={room.id}
    onthread={thread.run}
    threadOpen={thread.open}
    canEdit={view.canEdit}
    canDelete={view.canDelete}
    history={view.history}
    onforward={view.forward}
    {actions}
    {vb}
  />{:else}<button
    type="button"
    data-message-toolbar-entry
    data-chat-hover-only
    class="sr-only pointer-coarse:hidden"
    aria-label={vb.t("Ações desta mensagem")}
    onfocus={toolbar.enter}
    onclick={toolbar.enter}
  ></button>{/if}
