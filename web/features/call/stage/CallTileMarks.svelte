<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";

  /** Beside a person's name on their tile: microphone off, silenced for me, sharing the screen. */
  let {
    muted,
    silenced,
    sharing,
    t,
  }: { muted: boolean; silenced: boolean; sharing: boolean; t: Translate } =
    $props();
</script>

{#if muted}<span data-call-muted class="flex shrink-0 text-destructive-text"
    ><Icon icon="microphone-off-01" size={12} /><span class="sr-only"
      >{t("Microfone desligado")}</span
    ></span
  >{/if}{#if silenced}<span
    data-call-silenced
    class="flex shrink-0 text-call-muted-foreground"
    ><Icon icon="volume-x" size={12} /><span class="sr-only"
      >{t("Silenciado pra você")}</span
    ></span
  >{/if}{#if sharing}<Icon icon="monitor-01" size={12} />{/if}
