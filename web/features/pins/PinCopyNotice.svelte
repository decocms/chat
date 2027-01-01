<script lang="ts">
  import type { Translate } from "../../lib/translate";

  /** What the last "Copiar link" did (copyNotice.svelte.ts). */
  let { result, t }: { result: "copied" | "failed" | null; t: Translate } =
    $props();
</script>

{#if result === "copied"}
  <p
    role="status"
    class="m-0 px-2 font-sans text-xs leading-5 text-muted-foreground"
    data-pin-copy="copied"
  >
    {t("Link copiado")}
  </p>
{:else if result === "failed"}
  <p
    role="alert"
    class="m-0 px-2 font-sans text-xs leading-5 text-destructive-text"
    data-pin-copy="failed"
  >
    {t("Não deu para copiar o link.")}
  </p>
{/if}
