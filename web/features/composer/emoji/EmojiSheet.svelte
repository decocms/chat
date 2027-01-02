<script lang="ts">
  import type { Snippet } from "svelte";
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { Translate } from "../../../lib/translate";
  import { backCloses } from "../../phone-bar/backCloses.svelte";
  import EmojiGrid from "../EmojiGrid.svelte";
  import type { EmojiOpening, TriggerProps } from "./opening.svelte";
  /** The picker on a phone or a touch screen: a sheet from the bottom. */
  let {
    opening,
    t,
    account,
    trigger,
    data,
  }: {
    opening: EmojiOpening;
    t: Translate;
    account: string | undefined;
    trigger: Snippet<[TriggerProps]> | undefined;
    data: Record<`data-${string}`, string | undefined>;
  } = $props();
  backCloses(
    () => opening.open,
    () => {
      opening.open = false;
    },
  );
  const button = () =>
    opening.trigger({
      "aria-haspopup": "dialog",
      "aria-expanded": opening.open,
    });
</script>

{@render trigger?.(button())}
<Drawer bind:open={opening.open}>
  <DrawerContent
    side="bottom"
    closeLabel={t("Fechar")}
    onOpenAutoFocus={opening.opened}
    onCloseAutoFocus={opening.closed}
    data-emoji-picker="sheet"
    {...data}
    class="gap-2 px-3 pb-3 font-sans text-sm text-foreground"
  >
    <SheetTitle class="sr-only">{t("Emoji")}</SheetTitle>
    <EmojiGrid
      {t}
      {account}
      sheet
      bind:search={opening.search}
      bind:grid={opening.grid}
      onpick={opening.choose}
    />
  </DrawerContent>
</Drawer>
