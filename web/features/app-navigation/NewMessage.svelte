<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MeResult } from "../../../shared/schemas";
  import type { DrawerGrow } from "../../lib/studio/drawer";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { createSheetBack } from "../phone-bar/sheetBack";
  import { createNewMessage } from "./message/newMessage.svelte";
  import NewMessagePanel from "./message/NewMessagePanel.svelte";
  /**
   * The `+` on "Mensagens diretas". Someone from your rooms opens the DM at
   * once (a click, or Enter on the first match). The `+` on a person's row
   * adds them to a group instead (a chip each, with an x): two or more open a
   * private group conversation (src/rooms.ts openGroup, Thales e4f77560). An
   * email outside them goes as a message request with a first message, opened
   * when they accept. Your requests waiting for an answer sit under
   * "Enviados", with Cancelar.
   */
  const props: {
    me: MeResult;
    lang: HomeLanguage;
    /** Another button that opens it (the phone's home `+`), instead of the small `+`. */
    trigger?: Snippet<[{ props: Record<string, unknown> }]>;
    /** A "Nova sala" row on top: the phone's `+` makes a DM or a room (Gui #4572). */
    onroom?: (trigger?: HTMLElement) => void;
    /** A "Novo comunicado" row on top (shared/broadcast.ts): one message to many people, each in their DM with you. */
    onbroadcast?: () => void;
    /** A "Nova thread" row first (NewThreadLauncher, approved mock v2): a thread in a room you pick. */
    onthread?: () => void;
    /** The keys that open Nova thread too, shown on its row (not in the phone's sheet). */
    shortcut?: string;
    side?: "bottom" | "top";
    /** Phone: a sheet from the bottom, the screen's width, in place of the popover (Gimenes #6146, #6161). */
    sheet?: boolean;
    /** The sheet grows from the phone's floating bar and goes back into it (phone-bar/look.ts PILL_GROW), and the
     *  system's Back closes it. */
    grow?: DrawerGrow;
    /** Resolves with the DM's id when it opened, or nothing when it went as a request. */
    onconnect?: (email: string, text?: string) => Promise<string | undefined>;
    ondismiss?: (email: string) => Promise<void>;
    /** Opens a private group conversation with these people (two or more): resolves with its room's id. */
    ongroup?: (emails: string[]) => Promise<string>;
  } = $props();
  const message = createNewMessage(() => props);
  const grows = $derived(!!props.grow);
  $effect(() => {
    if (!grows) return;
    const back = createSheetBack(message.close);
    $effect(() => back.sync(message.open, message.leaves));
    return back.dispose;
  });
  const openSheet = () => {
    message.open = true;
  };
  const sheetWiring = () => ({
    "aria-haspopup": "dialog",
    "aria-expanded": message.open,
    onclick: openSheet,
  });
</script>

{#snippet button(wiring: Record<string, unknown>)}{@const opener = {
    props: wiring,
  }}{#if props.trigger}{@render props.trigger(opener)}{:else}<IconButton
      {...wiring}
      size="icon-xs"
      tooltipSide="bottom"
      label={homeText(props.lang, "newMessage")}
      data-new-message><Icon icon="plus" /></IconButton
    >{/if}{/snippet}
{#snippet panel()}<NewMessagePanel
    {message}
    me={props.me}
    lang={props.lang}
    sheet={props.sheet ?? false}
    shortcut={props.shortcut}
    canGroup={!!props.ongroup}
    onthread={props.onthread}
    onroom={props.onroom}
    onbroadcast={props.onbroadcast}
    ondismiss={props.ondismiss}
  />{/snippet}
{#if props.sheet}
  {@render button(sheetWiring())}
  <Drawer bind:open={message.open}>
    <DrawerContent
      side="bottom"
      grow={props.grow}
      closeLabel={homeText(props.lang, "close")}
      data-new-message-panel
      data-new-message-sheet
      class="gap-2 overflow-y-auto px-3 font-sans"
    >
      <SheetTitle class="sr-only"
        >{homeText(props.lang, "newMessage")}</SheetTitle
      >
      {@render panel()}
    </DrawerContent>
  </Drawer>
{:else}
  <Popover bind:open={message.open}>
    <PopoverTrigger>
      {#snippet child({ props: wiring })}{@render button(wiring)}{/snippet}
    </PopoverTrigger>
    <PopoverContent
      side={props.side ?? "bottom"}
      align="end"
      sideOffset={6}
      data-new-message-panel
      class="flex w-80 max-w-[calc(100vw-16px)] flex-col gap-2 p-2 font-sans"
    >
      {@render panel()}
    </PopoverContent>
  </Popover>
{/if}
