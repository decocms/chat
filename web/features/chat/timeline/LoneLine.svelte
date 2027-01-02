<script lang="ts">
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import type { MessageFooter as Footer } from "../model";
  import MessageFooter from "../MessageFooter.svelte";
  /** An agent works on the message that started the thread, and no message is here yet to carry the line. */
  let {
    footer,
    actions,
    vb,
  }: {
    footer: Footer;
    actions: Pick<ChatActions, "navigateRich">;
    vb: ChatBridge;
  } = $props();
  const open = (id: string) => actions.navigateRich?.({ kind: "thread", id });
</script>

<div class="px-3 pl-17">
  <div class="flex h-6 items-center select-none">
    <div class="min-w-0 flex-1">
      <MessageFooter {footer} {vb} onopen={open} />
    </div>
  </div>
</div>
