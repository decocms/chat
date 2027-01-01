<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import PhoneBar from "../../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../../app-navigation/PhoneBarItem.svelte";
  import { paneIcons, paneLabel } from "../../documents/paneIcons";
  import type { DocumentPane } from "../../documents/types";
  import type { FootBar } from "./footBar.svelte";
  import { menuPanes } from "./panes";
  import { pressed } from "./pressed";
  import type { HeaderSheet } from "./sheet.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  const {
    foot,
    sheet,
    roomThreads,
    panes,
    onPane,
    current,
    en,
    t,
  }: Pick<RoomHeaderProps, "onPane" | "current"> & {
    foot: FootBar;
    sheet: HeaderSheet;
    /** The room has a threads list. */
    roomThreads: boolean;
    panes: NonNullable<RoomHeaderProps["panes"]>;
    en: boolean;
    t: Translate;
  } = $props();
  const more = $derived(
    !!sheet.pane && sheet.pane !== "doc" && !sheet.searchingThreads,
  );
  const show = (pane: DocumentPane) => (event: Event) => {
    if (!pressed(event, current)) return;
    foot.more = false;
    onPane?.(pane);
  };
</script>

<!-- The room's bar: the same in a room and in its threads, and the same component as the home's tabs. It hides while the
     keyboard is open (`data-keyboard`, watchKeyboard: not the focus, Gimenes msg 3238); the room keeps its place under
     the composer (RoomScene's tabbar). -->
<PhoneBar
  data-phone-thread-bar
  aria-label={t("Barra da thread")}
  class="[:root[data-keyboard]_&]:hidden"
  ><PhoneBarItem
    data-phone-thread-item="inbox"
    label={t("Inbox")}
    icon="cube"
    vivid
    {t}
    onclick={foot.inbox}
  />{#if roomThreads}<PhoneBarItem
      data-phone-thread-item="threads"
      label={t("Threads")}
      icon="layers-two-01"
      active={sheet.threads || sheet.searchingThreads}
      {t}
      onclick={foot.threads}
    />{/if}<PhoneBarItem
    data-phone-thread-item="chat"
    label={t("Chat")}
    icon="message-dots-square"
    active={!sheet.pane && !sheet.threads}
    {t}
    onclick={foot.chat}
  /><PhoneBarItem
    data-phone-thread-item="doc"
    data-room-pane-button="doc"
    label={paneLabel("doc", en)}
    icon={paneIcons.doc}
    active={sheet.pane === "doc"}
    {t}
    onclick={foot.doc}
  /><PhoneBarItem
    data-phone-thread-item="mais"
    label={t("Mais")}
    icon="dots-horizontal"
    active={foot.more || more}
    {t}
    onclick={foot.openMore}
  /></PhoneBar
><Drawer bind:open={foot.more}
  ><DrawerContent
    side="bottom"
    closeLabel={t("Fechar")}
    data-phone-mais-sheet
    class="gap-1 overflow-y-auto px-3 font-sans text-sm"
    ><SheetTitle class="sr-only">{t("Mais")}</SheetTitle>
    {#each menuPanes(panes) as item (item.pane)}<Button
        variant="ghost"
        data-phone-mais-item={item.pane}
        aria-current={sheet.pane === item.pane ? "page" : undefined}
        class="h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal aria-[current=page]:bg-accent"
        onclick={show(item.pane)}
        ><Icon
          icon={item.icon}
          size={20}
          class="text-muted-foreground"
        />{item.label}</Button
      >{/each}</DrawerContent
  ></Drawer
>
