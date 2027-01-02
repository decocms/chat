<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import Button from "../../../lib/studio/Button.svelte";
  import ThreadCreated from "./ThreadCreated.svelte";
  import { originPlace } from "./origin";
  /** Under the thread's first message: the number of replies, and the way back to where the message is. */
  let {
    origin,
    room,
    replyCount,
    undoable,
    onundo,
    vb,
    onopen,
  }: {
    origin: ChatMessage;
    room: Room;
    replyCount: number;
    undoable: boolean;
    onundo: () => void;
    vb: ChatBridge;
    onopen: ChatActions["navigate"];
  } = $props();
  const open = () => onopen(origin.id, origin.thread);
  const count = () =>
    replyCount === 1
      ? vb.t("1 resposta")
      : vb.t("{n} respostas", { n: replyCount });
</script>

<div
  class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground"
>
  {#if undoable}<ThreadCreated {onundo} {vb} />{:else}<span>{count()}</span
    >{/if}<Button
    variant="ghost"
    size="sm"
    data-origin-id={origin.id}
    onclick={open}>{originPlace(origin, room, vb)} ↩</Button
  >
</div>
