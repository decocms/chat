<script lang="ts">
  import type { Snippet } from "svelte";
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  /** "Salas da empresa" on a phone: a sheet from the bottom. */
  let {
    open = $bindable(),
    title,
    lang,
    children,
  }: {
    open: boolean;
    title: string;
    lang: HomeLanguage;
    children: Snippet;
  } = $props();
  let sheet = $state.raw<HTMLElement | null>(null);
  const focusSheet = (event: Event) => {
    // Focus the sheet, not its ×: no ring or tooltip on open, Tab still walks the rows.
    event.preventDefault();
    sheet?.focus();
  };
  const close = () => {
    open = false;
  };
</script>

<Drawer bind:open>
  <DrawerContent
    side="bottom"
    closeLabel={homeText(lang, "close")}
    bind:ref={sheet}
    onOpenAutoFocus={focusSheet}
    tabindex={-1}
    data-company-rooms
    class="gap-2 overflow-y-auto px-3 font-sans"
  >
    <div class="flex items-center gap-2 pl-2">
      <SheetTitle class="m-0 min-w-0 flex-1 truncate text-base font-semibold"
        >{title}</SheetTitle
      >
      <IconButton
        size="icon-sm"
        label={homeText(lang, "close")}
        class="text-muted-foreground"
        onclick={close}><Icon icon="x" /></IconButton
      >
    </div>
    {@render children()}
  </DrawerContent>
</Drawer>
