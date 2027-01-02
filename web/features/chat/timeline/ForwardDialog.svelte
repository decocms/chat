<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import ForwardPicker from "../../forward/ForwardPicker.svelte";
  import { forwardPicking, stopForward } from "../../forward/selection";
  import type { ChatView } from "./view.svelte";
  /** The bar of selection mode is in the composer's place (RoomScene); its Encaminhar opens this picker. */
  let {
    forwarding,
    vb,
  }: { forwarding: ChatView["forwarding"]; vb: ChatBridge } = $props();
</script>

{#if forwarding.port}<ForwardPicker
    bind:open={() => forwardPicking.current, forwardPicking.set}
    port={forwarding.port}
    messages={forwarding.picked}
    ranged={forwarding.ranged}
    {vb}
    ondone={stopForward}
  />{/if}
