<script lang="ts">
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { HEADER_ICON_BUTTON } from "../shape";
  import { MENU, TABLET_MORE } from "./look";
  import type { HeaderThread } from "./thread.svelte";
  import type { Translate } from "./types";

  const { thread, t }: { thread: HeaderThread; t: Translate } = $props();
  // The last input in the window: a pointer or a key. A menu gives the focus back to its button only to the keyboard
  // (Enter, arrows, Esc), so no tooltip opens after a click (as ThreadMenu).
  let byPointer = true;
  const key = () => {
    byPointer = false;
  };
  const pointer = () => {
    byPointer = true;
  };
  const closed = (event: Event) => {
    if (byPointer) event.preventDefault();
  };
</script>

<svelte:window onkeydowncapture={key} onpointerdowncapture={pointer} />
<!-- No hover (a tablet), so no pencil after the title: the thread's actions in ⋮, as on the phone, never the panel's
     items. With hover there is no ⋮. -->
<DropdownMenu
  ><DropdownMenuTrigger
    >{#snippet child({ props })}<IconButton
        {...props}
        label={t("Mais opções")}
        tooltipSide="bottom"
        data-desktop-more
        size={HEADER_ICON_BUTTON}
        class={TABLET_MORE}><Icon icon="dots-vertical" size={18} /></IconButton
      >{/snippet}</DropdownMenuTrigger
  ><DropdownMenuContent
    align="end"
    sideOffset={6}
    data-desktop-more-menu
    class={MENU}
    onCloseAutoFocus={closed}
    ><DropdownMenuItem
      data-desktop-more-item="link"
      class="[@media(hover:hover)]:hidden"
      onSelect={thread.copyLink}
      ><Icon icon="link-01" />{t("Copiar link da thread")}</DropdownMenuItem
    ><DropdownMenuItem
      data-desktop-more-item="rename"
      class="[@media(hover:hover)]:hidden"
      onSelect={thread.openRename}
      ><Icon icon="pencil-01" />{t("Renomear thread")}</DropdownMenuItem
    >{#if thread.debatable}<DropdownMenuItem
        data-desktop-more-item="debate"
        onSelect={thread.debate}
        ><Icon icon="message-dots-square" />{t(
          "Liberar conversa",
        )}</DropdownMenuItem
      >{/if}</DropdownMenuContent
  ></DropdownMenu
>
