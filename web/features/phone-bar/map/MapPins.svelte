<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { Translate } from "../../../lib/translate";
  /** The drawer's second level: everything that the room pinned. Its apps are in the strip at the top too. */
  let {
    t,
    onback,
    children,
  }: { t: Translate; onback(): void; children?: Snippet } = $props();
</script>

<div class="flex min-w-0 items-center gap-2">
  <IconButton
    label={t("Voltar")}
    size="icon"
    data-phone-map-back
    class="-ml-2 size-11 shrink-0 rounded-full"
    onclick={onback}><Icon icon="arrow-left" size={20} /></IconButton
  ><SheetTitle class="min-w-0 flex-1 text-base leading-5 font-semibold"
    >{t("Fixados")}</SheetTitle
  >
</div>
{@render children?.()}
