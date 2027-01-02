<script lang="ts">
  import ErrorState from "../../../lib/components/ErrorState.svelte";
  import PaneLoading from "../../../lib/components/PaneLoading.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const t = $derived(props.shell.services.t);
</script>

<!-- Beside the Inbox's list with no thread open, on a computer: the smart Inbox opening (`/` lands there), or why it
  could not open, with a retry. No old landing (HomeNotice). -->
{#if props.shell.desk.landing === "failed"}<div
    data-smart-landing="failed"
    class="flex h-full min-h-0 items-center justify-center p-4"
  >
    <div class="max-w-md">
      <ErrorState
        title={t("Não deu para abrir o Inbox.")}
        onretry={props.shell.desk.land}
        retryLabel={t("Tentar de novo")}
      />
    </div>
  </div>{:else}<div data-smart-landing="opening" class="h-full min-h-0">
    <PaneLoading label={t("Abrindo o Inbox…")} />
  </div>{/if}
