<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { BriefRow } from "../brief";
  import BriefAvatar from "./BriefAvatar.svelte";
  import type { RowLook } from "./look";
  import type { BriefSummary } from "./summary.svelte";
  /** Phone: the actions of a row, after a long press on it. */
  let { look, summary }: { look: RowLook; summary: BriefSummary } = $props();
  const press = $derived(look.press);
  const words = $derived(look.words);
  const row = $derived(press.held);
  const what = (held: BriefRow) =>
    held.group === "needs"
      ? words.verb(held.verb)
      : words.t("parece concluída");
  const keepFocus = (event: Event) => event.preventDefault();
  const open = () => press.act(summary.open);
  const conclude = () => press.act(summary.conclude);
  const keep = () => press.act(summary.keep);
  const snooze = () => press.act(summary.snooze);
  const dismiss = () => press.act(summary.dismiss);
</script>

<Drawer bind:open={press.sheet}>
  <DrawerContent
    side="bottom"
    closeLabel={words.t("Cancelar")}
    onOpenAutoFocus={keepFocus}
    data-brief-sheet
    class="gap-1 px-2 pb-2 font-sans"
  >
    {#if row}
      <div
        class="flex items-center gap-2.5 border-b border-border px-2.5 pt-2 pb-2.5"
      >
        <BriefAvatar book={row.book} room={row.room} {look} size="xs" /><span
          class="min-w-0 flex-1"
          ><SheetTitle class="m-0 truncate text-base font-semibold"
            >{row.title}</SheetTitle
          ><span class="block truncate text-[13px] text-muted-foreground"
            >{row.room} · {what(row)}</span
          ></span
        >
      </div>
      <Button variant="menu" size="xl" data-brief-sheet-open onclick={open}
        ><Icon icon="link-external-01" size={18} />{words.t(
          "Abrir a thread",
        )}</Button
      ><Button
        variant="menu"
        size="xl"
        data-brief-sheet-conclude
        onclick={conclude}
        ><Icon icon="check" size={18} />{words.t("Concluir")}</Button
      >{#if row.group === "done"}<Button
          variant="menu"
          size="xl"
          data-brief-sheet-keep
          onclick={keep}
          ><Icon icon="x" size={18} />{words.t("Não fechar")}</Button
        >{:else}<Button
          variant="menu"
          size="xl"
          data-brief-sheet-snooze
          onclick={snooze}
          ><Icon icon="clock" size={18} />{words.t(
            "Adiar até amanhã 9h",
          )}</Button
        ><Button
          variant="menu"
          size="xl"
          data-brief-sheet-dismiss
          onclick={dismiss}
          ><Icon icon="bell-off-01" size={18} />{words.t(
            "Dispensar até precisar de você",
          )}</Button
        >{/if}<Button
        variant="menu"
        size="xl"
        class="justify-center text-muted-foreground"
        onclick={press.close}>{words.t("Cancelar")}</Button
      >{/if}
  </DrawerContent>
</Drawer>
