<script lang="ts">
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import { phoneBarHere } from "../../phone-bar/here";
  import type { MessageActing } from "./controller.svelte";
  import SheetReactions from "./SheetReactions.svelte";
  import SheetRow from "./SheetRow.svelte";
  /** The phone's actions sheet (Gimenes #4402): every action the hover toolbar and its menu have. */
  let {
    acting,
    messageId,
    canReact,
    open,
    setOpen,
    vb,
  }: {
    acting: MessageActing;
    messageId: number;
    canReact: boolean;
    open: boolean;
    setOpen: (open: boolean) => void;
    vb: ChatBridge;
  } = $props();
  const onPhone = phoneBarHere();
  // State, not a plain variable: the dialog reads it back to move the focus into the sheet and keep it there.
  let box = $state.raw<HTMLElement | null>(null);
  const setBox = (node: HTMLElement | null) => {
    box = node;
  };
  // Focus the sheet, not the first reaction: no ring and no tooltip on open; Tab still walks the rows.
  function focusSheet(event: Event) {
    event.preventDefault();
    box?.focus();
  }
</script>

<Drawer bind:open={() => open, setOpen}>
  <DrawerContent
    side="bottom"
    closeLabel={vb.t("Fechar")}
    bind:ref={() => box, setBox}
    tabindex={-1}
    onOpenAutoFocus={focusSheet}
    data-message-sheet={messageId}
    class="gap-1 overflow-y-auto px-3 font-sans text-sm"
  >
    <SheetTitle class="sr-only">{vb.t("Ações desta mensagem")}</SheetTitle>
    <!-- The drawer has its own handle. With the phone's bottom bar it is the only one. -->
    {#if !onPhone()}<div
        aria-hidden="true"
        data-sheet-second-handle
        class="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-border"
      ></div>{/if}
    {#if canReact}<SheetReactions {acting} {messageId} {vb} />{/if}
    {#each acting.sheetRows() as action (action.key)}<SheetRow
        {action}
        onact={acting.fromSheet}
      />{/each}
  </DrawerContent>
</Drawer>
