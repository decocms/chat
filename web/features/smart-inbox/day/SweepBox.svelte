<script lang="ts">
  import type { BriefSweep } from "../../../../shared/inboxBrief";
  import Button from "../../../lib/studio/Button.svelte";
  import { BOX, LIST, type RowLook } from "./look";
  import type { Sweep } from "./sweep.svelte";
  import SweepRow from "./SweepRow.svelte";
  /** "Dispensar N paradas": the list to review; what stays checked is dismissed. */
  let {
    rows,
    sweep,
    look,
  }: { rows: readonly BriefSweep[]; sweep: Sweep; look: RowLook } = $props();
  const t = $derived(look.words.t);
  const all = () => t("Dispensar {n} paradas", { n: rows.length });
  const title = () => (rows.length === 1 ? t("Dispensar 1 parada") : all());
  const confirm = () => t("Dispensar {n}", { n: sweep.picked.length });
  const pick = (key: string, on: boolean) => sweep.pick(key, on);
</script>

<section data-brief-sweep aria-label={all()} class={BOX}>
  <div class="border-b border-border px-3 py-2.5">
    <b class="font-semibold">{title()}</b>
    <p class="m-0 text-[12.5px] text-muted-foreground">
      {t(
        "Saem do Inbox só para você e voltam quando alguém precisar de você. Desmarque o que quer manter.",
      )}
    </p>
  </div>
  <ul class={LIST}>
    {#each rows as row (row.key)}<SweepRow
        {row}
        {look}
        picked={sweep.picked.includes(row.key)}
        onpick={pick}
      />{/each}
  </ul>
  <div
    class="flex items-center justify-end gap-2 border-t border-border px-3 py-2.5"
  >
    <Button
      variant="outline"
      size="sm"
      data-brief-sweep-cancel
      onclick={sweep.hide}>{t("Cancelar")}</Button
    ><Button
      size="sm"
      data-brief-sweep-confirm
      disabled={!sweep.picked.length}
      onclick={sweep.confirm}>{confirm()}</Button
    >
  </div>
</section>
