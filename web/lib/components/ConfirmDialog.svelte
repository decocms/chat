<script lang="ts">
  import type { ComponentProps } from "svelte";
  import AlertDialog from "../studio/AlertDialog.svelte";
  import AlertDialogContent from "../studio/AlertDialogContent.svelte";
  import AlertDialogDescription from "../studio/AlertDialogDescription.svelte";
  import AlertDialogHeader from "../studio/AlertDialogHeader.svelte";
  import AlertDialogTitle from "../studio/AlertDialogTitle.svelte";
  import { cn } from "../studio/cn";
  import ConfirmDialogActions from "./ConfirmDialogActions.svelte";
  import { returnFocusTo } from "./returnFocus";
  import { studioType } from "./type";

  /** A destructive confirmation on the Studio alert dialog: Cancel takes focus, the action stays open until the caller closes it. */
  let {
    open = $bindable(false),
    title,
    description,
    busy = false,
    error = "",
    onOpenChange,
    returnFocus,
    ...actions
  }: Omit<ComponentProps<typeof ConfirmDialogActions>, "cancelButton"> & {
    open?: boolean;
    title: string;
    description?: string;
    error?: string;
    onOpenChange?: (open: boolean) => void;
    returnFocus?: () => HTMLElement | null;
  } = $props();
  let cancelButton = $state.raw<HTMLElement | null>(null);
  function focusCancel(event: Event) {
    event.preventDefault();
    cancelButton?.focus();
  }
  const giveFocusBack = (event: Event) => returnFocusTo(event, returnFocus?.());
  function stayWhileBusy(event: KeyboardEvent) {
    if (busy) event.preventDefault();
  }
</script>

<AlertDialog bind:open {onOpenChange}>
  <AlertDialogContent
    class={cn(studioType, "text-sm text-foreground")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
    onOpenAutoFocus={focusCancel}
    onCloseAutoFocus={giveFocusBack}
    onEscapeKeydown={stayWhileBusy}
  >
    <AlertDialogHeader>
      <AlertDialogTitle>{title}</AlertDialogTitle>
      {#if description}<AlertDialogDescription
          class="whitespace-pre-wrap break-words"
          >{description}</AlertDialogDescription
        >{/if}
    </AlertDialogHeader>
    {#if error}<p role="alert" class="m-0 text-sm text-destructive-text">
        {error}
      </p>{/if}
    <ConfirmDialogActions {...actions} {busy} bind:cancelButton />
  </AlertDialogContent>
</AlertDialog>
