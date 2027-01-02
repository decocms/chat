<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Checkbox from "../../../lib/studio/Checkbox.svelte";
  /** The checkbox of selection mode. The click is the message's (in the capture phase): the box only shows the state. */
  let {
    messageId,
    picked,
    continuous,
    vb,
  }: {
    messageId: number;
    picked: boolean;
    continuous: boolean;
    vb: ChatBridge;
  } = $props();
</script>

<Checkbox
  checked={picked}
  aria-label={vb.t("Selecionar mensagem")}
  data-forward-check={messageId}
  class="absolute -left-8 animate-in [--tw-enter-opacity:0] duration-150 motion-reduce:animate-none {continuous
    ? 'top-1'
    : 'top-3'}"
/>
