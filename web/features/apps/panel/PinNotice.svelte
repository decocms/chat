<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** What became of the last pin: on its way, or not known. */
  let { panel, t }: { panel: AppsPanelView; t: AppsProps["t"] } = $props();
  const review = (event: Event) =>
    panel.press(() => panel.owner.pin.review())(event);
</script>

{#if panel.pinPhase === "pending" || panel.pinPhase === "waiting"}<p
    role="status"
    class="text-sm text-muted-foreground"
  >
    {t("Esperando confirmação…")}
  </p>{:else if panel.pinPhase === "unconfirmed"}<div
    role="alert"
    class="space-y-2 text-sm"
  >
    <p>
      {t("Não sabemos se fixou. Confira.")}
    </p>
    <Button variant="outline" onclick={review}>{t("Tentar de novo")}</Button>
  </div>{/if}
