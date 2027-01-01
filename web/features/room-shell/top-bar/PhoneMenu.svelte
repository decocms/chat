<script lang="ts">
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { DocumentPane } from "../../documents/types";
  import { MENU, PHONE_MORE } from "./look";
  import { menuPanes, type PhonePane } from "./panes";
  import PhoneMenuCall from "./PhoneMenuCall.svelte";
  import PhoneMenuPane from "./PhoneMenuPane.svelte";
  import PhoneMenuSection from "./PhoneMenuSection.svelte";
  import PhoneMenuStatus from "./PhoneMenuStatus.svelte";
  import PhoneMenuThread from "./PhoneMenuThread.svelte";
  import type { HeaderPlace } from "./place.svelte";
  import type { HeaderThread } from "./thread.svelte";
  import type { RoomHeaderProps, Translate } from "./types";
  import { callLabel } from "./words";

  const {
    bar,
    place,
    thread,
    menu,
    open,
    t,
  }: {
    bar: RoomHeaderProps;
    place: HeaderPlace;
    thread: HeaderThread;
    /** The panes that are not buttons, where there is no foot bar. */
    menu: readonly PhonePane[];
    /** The pane that is open. */
    open: DocumentPane | null;
    t: Translate;
  } = $props();
  const { epic, footBar } = $derived(place);
  const panes = () => (footBar ? menuPanes(bar.panes ?? []) : menu);
  /** It has the thread's section, or the room's. */
  const named = () => footBar || !!epic;
  const show = (pane: DocumentPane) => () => {
    if (bar.current()) bar.onPane?.(pane);
  };
</script>

<!-- Phone (B, Gimenes #6016, #6032, #6052): ⋮ holds the call and the room's panes. With the foot bar (Gimenes, df22340d
     msg 5130) it has the thread's section, the call's (the call and "Call sem gravar") and the panes that are not in the
     bar (Equipe, Lembretes, the side file; msg 5160). -->
<DropdownMenu
  ><DropdownMenuTrigger
    >{#snippet child({ props })}<IconButton
        {...props}
        label={t("Mais opções")}
        tooltipSide="bottom"
        data-phone-more
        size="icon"
        class={PHONE_MORE}><Icon icon="dots-vertical" size={20} /></IconButton
      >{/snippet}</DropdownMenuTrigger
  ><DropdownMenuContent
    align="end"
    sideOffset={6}
    data-phone-more-menu
    class={MENU}
    ><!-- Sections (Gimenes, df22340d msgs 5130, 5173): a thread's status on top, the four states with the current one
          checked (the desktop pill's EpicStatusChoices; the phone has no pill, #4065); then the thread's (the room's in
          its main), the call's, and the panes that are not in the foot bar (a DM, a group and the smart Inbox's main: all
          their panes). -->{#if epic}<PhoneMenuStatus
        {epic}
        header={bar.header}
        list={bar.list}
        {t}
      /><DropdownMenuSeparator />{/if}{#if named()}<PhoneMenuThread
        main={place.main}
        renamable={place.renamable}
        killable={place.killable}
        {thread}
        {t}
      />{/if}{#if bar.onstartcall}{#if named()}<DropdownMenuSeparator
        />{/if}<PhoneMenuCall
        label={callLabel(place, t)}
        onstart={bar.onstartcall}
        onplain={bar.onstartcallplain}
        current={bar.current}
        {t}
      />{/if}{#if panes().length}{#if named() || bar.onstartcall}<DropdownMenuSeparator
        />{/if}<PhoneMenuSection id="panes"
        >{#each panes() as item (item.pane)}<PhoneMenuPane
            {item}
            tinted={footBar}
            open={open === item.pane}
            onselect={show(item.pane)}
          />{/each}</PhoneMenuSection
      >{/if}</DropdownMenuContent
  ></DropdownMenu
>
