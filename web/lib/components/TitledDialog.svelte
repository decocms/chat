<script lang="ts">
  import type { Snippet } from "svelte";
  import Dialog from "../studio/Dialog.svelte";
  import DialogContent from "../studio/DialogContent.svelte";
  import DialogDescription from "../studio/DialogDescription.svelte";
  import DialogHeader from "../studio/DialogHeader.svelte";
  import DialogTitle from "../studio/DialogTitle.svelte";
  import { cn } from "../studio/cn";
  import { returnFocusTo } from "./returnFocus";
  import { studioType } from "./type";

  /** The Studio dialog with its title, optional description and a translated close button. */
  let {
    open = $bindable(false),
    title,
    description,
    children,
    closeLabel,
    onOpenChange,
    initialFocus,
    returnFocus,
    class: className,
  }: {
    open?: boolean;
    title: string;
    description?: string;
    children: Snippet;
    closeLabel: string;
    onOpenChange?: (open: boolean) => void;
    initialFocus?: () => HTMLElement | null;
    returnFocus?: () => HTMLElement | null;
    /** Extra classes for the content box, e.g. a fixed height. */
    class?: string;
  } = $props();
  function focusFirst(event: Event) {
    const target = initialFocus?.();
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
  const giveFocusBack = (event: Event) => returnFocusTo(event, returnFocus?.());
</script>

<Dialog bind:open {onOpenChange}>
  <DialogContent
    {closeLabel}
    preventScroll={false}
    preventOverflowTextSelection={false}
    onOpenAutoFocus={focusFirst}
    onCloseAutoFocus={giveFocusBack}
    class={cn(
      studioType,
      "flex max-h-[90dvh] flex-col overflow-auto text-sm text-foreground",
      className,
    )}
  >
    <DialogHeader class="pr-8">
      <DialogTitle>{title}</DialogTitle>
      {#if description}<DialogDescription>{description}</DialogDescription>{/if}
    </DialogHeader>
    {@render children()}
  </DialogContent>
</Dialog>
