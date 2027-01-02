<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  let {
    trigger,
    messageId,
    copied,
    vb,
  }: {
    trigger: Record<string, unknown>;
    messageId: number;
    /** An action of the menu just copied: the button says it. */
    copied: boolean;
    vb: ChatBridge;
  } = $props();
</script>

<IconButton
  {...trigger}
  label={copied ? vb.t("Copiado") : vb.t("Mais ações")}
  data-more-actions={messageId}
  class="rounded-full text-muted-foreground hover:text-foreground data-[state=open]:bg-accent"
  ><Icon icon={copied ? "check" : "dots-horizontal"} size={16} /></IconButton
>
