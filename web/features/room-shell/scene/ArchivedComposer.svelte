<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import ComposerSlot from "../../composer/ComposerSlot.svelte";
  import type { RoomArchive } from "./archive.svelte";

  /** In an archived room's composer: it is read-only, and the way to write again. */
  const {
    archive,
    covered,
    t,
  }: { archive: RoomArchive; covered: boolean; t: Translate } = $props();
</script>

<div
  data-archived-composer
  class="m-3 flex min-w-0 flex-col overflow-hidden rounded-lg border border-dashed border-border"
>
  <!-- As in a composer: a card at the foot would cover the button on a phone. -->
  <ComposerSlot {t} {covered} />
  <div class="flex flex-wrap items-center gap-3 px-4 py-2">
    <Icon icon="archive" class="shrink-0 text-muted-foreground" />
    <span class="min-w-0 flex-1 text-sm text-muted-foreground"
      >{t("Sala arquivada: só leitura.")}</span
    ><Button
      variant="outline"
      disabled={archive.restoring}
      aria-busy={archive.restoring || undefined}
      onclick={archive.restore}>{t("Restaurar para escrever")}</Button
    >
  </div>
</div>
