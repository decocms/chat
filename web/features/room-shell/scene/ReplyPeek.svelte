<script lang="ts">
  import { visibleChatMessages } from "../../chat/privacy";
  import FocusPeek from "../FocusPeek.svelte";
  import type { SceneView } from "./types";

  /** What came back in the thread that you write to, while a pane hides its chat. */
  const {
    view,
    me,
    onopen,
  }: { view: SceneView | null; me: string | undefined; onopen(): void } =
    $props();
  const list = $derived(
    view?.chat && view.composer
      ? visibleChatMessages(view.chat.room, view.composer.thread)
      : null,
  );
  const unsent = ({
    drafts,
    room,
    thread,
  }: NonNullable<SceneView["composer"]>) =>
    drafts.entry({ account: room.me, roomId: room.id, thread }).outbox;
</script>

{#if view?.chat && view.composer && me && list}<FocusPeek
    room={view.chat.room}
    thread={view.composer.thread}
    {list}
    {me}
    vb={view.chat.vb}
    outbox={unsent(view.composer)}
    {onopen}
  />{/if}
