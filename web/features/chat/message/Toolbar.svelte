<script lang="ts">
  import MessageActions from "../MessageActions.svelte";
  import type { MessageView } from "./message.svelte";
  import type { MessageScene } from "./types";
  /** The message's actions, mounted on the first hover or focus. */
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

<MessageActions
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
/>
