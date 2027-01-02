<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  /** You are here: on a tile and on a small place. */
  let { t }: { t: Translate } = $props();
</script>

<Icon icon="check" size={16} class="size-4 shrink-0 text-foreground" /><span
  class="sr-only">{t("Você está aqui")}</span
>
