<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { Epic } from "../../../../shared/room";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { broadcastDoneLine } from "../../broadcasts/model";
  import { phoneBarHere } from "../../phone-bar/here";
  /** The end of a thread that is done. */
  let { epic, vb }: { epic: Epic; vb: Pick<ChatBridge, "t" | "name"> } =
    $props();
  const onPhone = phoneBarHere();
  const named = () => broadcastDoneLine(epic, vb.t, vb.name);
</script>

<div
  data-chat-end
  class="mx-3 mt-4 space-y-1 rounded-surface border border-border p-4"
>
  <!-- The room does not keep who marked a thread: with the phone's bottom bar the card does not say that an agent did. -->
  {#if onPhone()}<p class="m-0 flex items-center gap-1.5 font-medium">
      <Icon
        icon="check-circle"
        size={16}
        class="size-4 shrink-0 text-success"
      />{named() ?? vb.t("Feito")}
    </p>{:else}<p class="m-0 font-medium">
      ✓ {named() ?? vb.t("Agent fez")}
    </p>{/if}
  <p class="m-0 text-xs text-muted-foreground">
    {vb.t("Escreva aqui pra continuar: ele reabre.")}
  </p>
</div>
