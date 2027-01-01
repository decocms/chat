<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";

  /** A Sala privada, for a member who is not its owner: why there is no field. */
  let { t }: { t: ChatBridge["t"] } = $props();
</script>

<div
  data-private-owner-only
  class="flex gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-muted-foreground"
>
  <Icon icon="lock-01" size={16} class="mt-0.5 shrink-0" />
  <p class="m-0">
    {t("Esta é uma sala privada: só o dono convida pessoas.")}
  </p>
</div>
