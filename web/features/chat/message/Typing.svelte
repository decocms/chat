<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  const props: {
    messageId: number;
    typing: string | undefined;
    vb: ChatBridge;
  } = $props();
  function text() {
    const { messageId, typing, vb } = props;
    if (!typing) return vb.t("pensando…");
    const note =
      vb.typingNote?.(messageId) ||
      vb.t("pensando ({mode})", { mode: vb.typingLabel?.(typing) ?? typing });
    return `${note}…`;
  }
</script>

<p data-message-typing role="status" class="m-0 text-muted-foreground">
  {text()}
</p>
