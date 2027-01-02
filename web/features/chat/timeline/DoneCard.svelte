<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { Epic } from "../../../../shared/room";
  import { broadcastDoneLine } from "../../broadcasts/model";
  let { epic, vb }: { epic: Epic; vb: Pick<ChatBridge, "t" | "name"> } =
    $props();
  const line = () =>
    broadcastDoneLine(epic, vb.t, vb.name) ?? vb.t("Agent fez");
</script>

<div
  data-chat-end
  class="mx-3 mt-4 space-y-1 rounded-surface border border-border p-4"
>
  <p class="m-0 font-medium">
    ✓ {line()}
  </p>
  <p class="m-0 text-xs text-muted-foreground">
    {vb.t("Escreva aqui pra continuar: ele reabre.")}
  </p>
</div>
