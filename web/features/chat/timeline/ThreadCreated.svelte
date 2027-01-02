<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  let { onundo, vb }: { onundo: () => void; vb: Pick<ChatBridge, "t"> } =
    $props();
</script>

<span
  data-thread-undo
  role="status"
  class="flex items-center gap-1 text-foreground"
  ><Icon icon="check-circle" size={14} />{vb.t("Thread criada")}<Button
    variant="link"
    size="sm"
    class="h-auto px-1"
    onclick={onundo}>{vb.t("Desfazer")}</Button
  ></span
>
