<script lang="ts">
  import { client } from "../../lib/client/api";
  import { VibeStaleAlertsBody } from "../../../shared/schemas";
  import Switch from "../../lib/studio/Switch.svelte";
  import { createApplicationCopy } from "../application/copy";

  let { on, lang }: { on: boolean; lang: "pt" | "en" } = $props();
  let pending = $state<boolean | null>(null),
    saved = $state<boolean | null>(null),
    failed = $state(false);
  const t = $derived(createApplicationCopy(lang));
  $effect(() => {
    if (saved === on) saved = null;
  });

  async function set(wanted: boolean) {
    pending = wanted;
    failed = false;
    try {
      const r = await client("/").api.me["vibe-stale-alerts"].$post({
        json: { on: wanted },
      });
      const result = VibeStaleAlertsBody.safeParse(await r.json());
      if (r.ok && result.success) saved = result.data.on;
      else failed = true;
    } catch {
      failed = true;
    } finally {
      pending = null;
    }
  }
</script>

<div class="flex min-h-14 items-center justify-between gap-4 px-4 py-3">
  <span class="flex min-w-0 flex-col gap-0.5">
    <span id="settings-vibe-stale-alerts">{t("Avisos de threads paradas")}</span
    >
    <span class="text-xs leading-4 text-muted-foreground">
      {t(
        "O @vibe avisa na Caixa de entrada quando uma thread sua fica parada por 3 dias.",
      )}
    </span>
    {#if failed}
      <span role="alert" class="text-xs text-destructive">
        {t("Não deu para salvar. Tente de novo.")}
      </span>
    {/if}
  </span>
  <Switch
    checked={pending ?? saved ?? on}
    disabled={pending !== null}
    onCheckedChange={(wanted) => void set(wanted)}
    aria-labelledby="settings-vibe-stale-alerts"
  />
</div>
