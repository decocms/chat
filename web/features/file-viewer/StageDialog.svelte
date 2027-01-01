<script lang="ts" module>
  import type { Snippet } from "svelte";

  /**
   * The one full-screen stage every opened image, PDF, HTML file and room app ("Expandir") uses: the solid dark
   * surface over the whole window, one title bar (title, the caller's actions, close) and the content below. Only
   * the content differs between kinds, so they can never drift into different surfaces again.
   */
  type StageDialogProps = {
    open: boolean;
    title: string;
    closeLabel: string;
    onclose: () => void;
    /** The title bar's controls before the close button. */
    actions?: Snippet;
    children: Snippet;
    ref?: HTMLElement | null;
    onkeydown?: (event: KeyboardEvent) => void;
    onCloseAutoFocus?: (event: Event) => void;
    /** False: on a phone the title is only for screen readers, so the actions fit in the bar (Gimenes, df22340d). */
    titleOnPhone?: boolean;
    [data: `data-${string}`]: unknown;
  };
</script>

<script lang="ts">
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { stageDividerClass, stageTone } from "./stage";

  let {
    open,
    title,
    closeLabel,
    onclose,
    actions,
    children,
    ref = $bindable(null),
    onkeydown,
    onCloseAutoFocus,
    titleOnPhone = true,
    ...rest
  }: StageDialogProps = $props();
  const change = (next: boolean) => {
    if (!next) onclose();
  };
  // The dialog itself, not its first button: that button's tooltip would open and take the first Esc (Gimenes #5585).
  const focusDialog = (event: Event) => {
    event.preventDefault();
    ref?.focus();
  };
</script>

<Dialog {open} onOpenChange={change}>
  <DialogContent
    bind:ref
    {...rest}
    data-stage
    class="inset-0 top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-call-stage p-0 font-sans text-sm text-call-foreground shadow-none outline-none backdrop-blur-none md:max-w-none"
    closeButtonClassName="hidden"
    {closeLabel}
    {onkeydown}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
    onOpenAutoFocus={focusDialog}
    {onCloseAutoFocus}
  >
    <DialogHeader
      class="flex-row items-center gap-1 space-y-0 px-3 py-2 text-left {titleOnPhone
        ? ''
        : 'max-md:justify-end'}"
    >
      <DialogTitle
        class="min-w-0 flex-1 truncate font-sans text-call-foreground {titleOnPhone
          ? ''
          : 'max-md:sr-only'}">{title}</DialogTitle
      >
      {@render actions?.()}
      <span class={stageDividerClass}></span>
      <IconButton
        label={closeLabel}
        tooltipSide="bottom"
        size="icon"
        class={stageTone}
        onclick={onclose}><Icon icon="x" size={18} /></IconButton
      >
    </DialogHeader>
    {@render children()}
  </DialogContent>
</Dialog>
