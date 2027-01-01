<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { Blur } from "../blur";
  import type { CameraPreview } from "./cameraPreview.svelte";
  import type { Translate } from "../../../lib/translate";

  /** "Fundo": how much of the background is out of focus. */
  let { preview, t }: { preview: CameraPreview; t: Translate } = $props();
  const levels = (): [Blur, string][] => [
    ["none", t("Sem desfoque")],
    ["light", t("Leve")],
    ["strong", t("Forte")],
  ];
  const pick = (level: Blur) => () => preview.pick(level);
</script>

<div class="flex flex-wrap items-center gap-2">
  <span class="text-xs text-muted-foreground">{t("Fundo")}</span>
  <div role="group" aria-label={t("Fundo")} class="flex gap-1">
    {#each levels() as [value, label] (value)}<Button
        size="sm"
        variant="outline"
        aria-pressed={preview.level === value}
        disabled={!preview.on || preview.loading}
        class="disabled:cursor-not-allowed"
        onclick={pick(value)}>{label}</Button
      >{/each}
  </div>
</div>
