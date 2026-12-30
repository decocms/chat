<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import PaneLoading from "../../lib/components/PaneLoading.svelte";
  import { createApplicationCopy } from "../application/copy";
  let {
    phase,
    lang,
    label,
    retry,
    current,
  }: {
    phase: "idle" | "loading" | "error" | "ready";
    lang: "en" | "pt";
    label: string;
    retry(): void;
    current(): boolean;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
</script>

{#if phase === "error"}<section
    data-deferred-view
    aria-label={label}
    class="space-y-3 p-4 font-sans text-sm text-foreground"
  >
    <p role="alert">
      {t("Não deu para carregar esta tela.")}
    </p>
    <Button
      variant="outline"
      onclick={(event) => {
        if (event.currentTarget.isConnected && current()) retry();
      }}>{t("Tentar de novo")}</Button
    >
  </section>{:else}<section
    data-deferred-view
    aria-label={label}
    aria-busy="true"
    class="flex h-full flex-col"
  >
    <PaneLoading label={lang === "en" ? "Loading…" : "Carregando…"} />
  </section>{/if}
