<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { LINK } from "./look";
  /** "Tudo em dia", once seen: one line. */
  let {
    counts,
    t,
    onback,
  }: { counts: string; t: Translate; onback: () => void } = $props();
</script>

<p
  data-brief-end="line"
  class="m-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground"
>
  <Icon icon="check" size={14} class="shrink-0 text-success" /><span
    class="font-medium text-foreground">{t("Tudo em dia")}</span
  >{#if counts}<span>· {counts}</span>{/if}<button
    type="button"
    class={LINK}
    onclick={onback}>{t("voltar ao resumo")}</button
  >
</p>
