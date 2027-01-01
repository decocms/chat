<script lang="ts">
  import type { Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import type { ChatBridge } from "../../app/chatTypes";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/cn";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";

  /** A dialog on a computer, a drawer on a phone. */
  let {
    open,
    wide,
    t,
    onback,
    ondrop,
    onopened,
    onclosed,
    children,
  }: {
    open: boolean;
    /** The list is wider than the picker. */
    wide: boolean;
    t: ChatBridge["t"];
    /** The dialog asks to close. */
    onback: () => void;
    /** A finger took the drawer away. */
    ondrop: () => void;
    /** It is on screen: the caller gives the focus. */
    onopened: (event: Event) => void;
    /** It is gone: the focus goes back to the field. */
    onclosed: () => void;
    children: Snippet;
  } = $props();
  const phone = new MediaQuery(MOBILE_QUERY);
  const change = (next: boolean) => {
    if (open && next === false) {
      if (phone.current) ondrop();
      else onback();
    }
  };
  const giveBack = (event: Event) => {
    event.preventDefault();
    // On a phone the field would open the keyboard.
    if (!phone.current) onclosed();
  };
</script>

{#if phone.current}<Drawer bind:open={() => open, change}>
    <DrawerContent
      side="bottom"
      closeLabel={t("Fechar")}
      data-schedule-dialog
      class={cn(studioType, "gap-4 overflow-y-auto px-4 pb-1 text-sm")}
      onOpenAutoFocus={onopened}
      onCloseAutoFocus={giveBack}
    >
      {@render children()}
    </DrawerContent>
  </Drawer>{:else}<Dialog bind:open={() => open, change}>
    <DialogContent
      closeLabel={t("Fechar")}
      data-schedule-dialog
      preventScroll={false}
      onOpenAutoFocus={onopened}
      onCloseAutoFocus={giveBack}
      class={cn(
        studioType,
        "flex max-h-[90dvh] flex-col gap-4 overflow-auto p-5 text-sm text-foreground",
        wide ? "md:max-w-115" : "md:max-w-82",
      )}
    >
      {@render children()}
    </DialogContent>
  </Dialog>{/if}
