<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Dismissed } from "./dismissed.svelte";
  import DismissedRow from "./DismissedRow.svelte";
  import { BOX, LIST, type RowLook } from "./look";
  /** "Dispensadas hoje": each row with "Trazer de volta". */
  let { dismissed, look }: { dismissed: Dismissed; look: RowLook } = $props();
  const t = $derived(look.words.t);
  const bringBack = (row: Dismissed["rows"][number]) =>
    void dismissed.bringBack(row);
</script>

<section data-brief-dismissed aria-label={t("Dispensadas hoje")} class={BOX}>
  <div class="flex items-start gap-2 border-b border-border py-2.5 pr-2 pl-3">
    <div class="min-w-0 flex-1">
      <b class="font-semibold">{t("Dispensadas hoje")}</b>
      <p class="m-0 text-[12.5px] text-muted-foreground">
        {t(
          "Saíram do Inbox só para você. Voltam sozinhas quando alguém precisar de você, ou agora, se trouxer de volta.",
        )}
      </p>
    </div>
    <IconButton
      label={t("Fechar")}
      size="icon-sm"
      class="text-muted-foreground"
      data-brief-dismissed-close
      onclick={dismissed.hide}><Icon icon="x" size={16} /></IconButton
    >
  </div>
  <ul class={LIST}>
    {#each dismissed.rows as row (row.key)}<DismissedRow
        {row}
        {look}
        bringing={dismissed.bringing.includes(row.key)}
        onbringback={bringBack}
      />{/each}
  </ul>
</section>
