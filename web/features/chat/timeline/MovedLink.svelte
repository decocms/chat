<script lang="ts">
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  let {
    id,
    thread,
    onopen,
    vb,
  }: {
    id: number;
    thread: string | undefined;
    onopen: ChatActions["navigate"];
    vb: Pick<ChatBridge, "t">;
  } = $props();
  const open = () => onopen(id, thread);
</script>

<Button
  variant="link"
  size="sm"
  data-moved-message={id}
  class="h-auto px-1 text-xs"
  onclick={open}>{vb.t("ver mensagem")}</Button
>
