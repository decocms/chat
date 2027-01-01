<script lang="ts" module>
  import { cn } from "../studio/cn";
  import { studioType } from "./type";

  /** A destructive confirmation on the Studio alert dialog: Cancel takes focus, the action stays open until the caller closes it. */
  type ConfirmDialogProps = {
    open?: boolean;
    title: string;
    description?: string;
    confirmLabel: string;
    cancelLabel: string;
    busy?: boolean;
    confirmDisabled?: boolean;
    error?: string;
    onconfirm: () => void;
    onOpenChange?: (open: boolean) => void;
    returnFocus?: () => HTMLElement | null;
  };
  const LOOK = cn(studioType, "text-sm text-foreground");
  /** A handler that does `act` in place of what the browser or the dialog would do. */
  const inPlace = (act: () => void) => (event: Event) => {
    event.preventDefault();
    act();
  };
</script>

<script lang="ts">
  import AlertDialog from "../studio/AlertDialog.svelte";
  import AlertDialogAction from "../studio/AlertDialogAction.svelte";
  import AlertDialogCancel from "../studio/AlertDialogCancel.svelte";
  import AlertDialogContent from "../studio/AlertDialogContent.svelte";
  import AlertDialogDescription from "../studio/AlertDialogDescription.svelte";
  import AlertDialogFooter from "../studio/AlertDialogFooter.svelte";
  import AlertDialogHeader from "../studio/AlertDialogHeader.svelte";
  import AlertDialogTitle from "../studio/AlertDialogTitle.svelte";
  import Spinner from "../studio/Spinner.svelte";
  import { returnFocusTo } from "./returnFocus";

  let {
    open = $bindable(false),
    title,
    description,
    confirmLabel,
    cancelLabel,
    busy = false,
    confirmDisabled = false,
    error = "",
    onconfirm,
    onOpenChange,
    returnFocus,
  }: ConfirmDialogProps = $props();
  let cancelButton = $state.raw<HTMLElement | null>(null);
  const focusCancel = inPlace(() => cancelButton?.focus());
  const confirm = inPlace(() => onconfirm());
  const giveFocusBack = (event: Event) => returnFocusTo(event, returnFocus?.());
  const stayWhileBusy = (event: KeyboardEvent) => {
    if (busy) event.preventDefault();
  };
</script>

<AlertDialog bind:open {onOpenChange}>
  <AlertDialogContent
    class={LOOK}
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
    <AlertDialogFooter>
      <AlertDialogCancel bind:ref={cancelButton} disabled={busy}
        >{cancelLabel}</AlertDialogCancel
      >
      <AlertDialogAction
        variant="destructive"
        disabled={busy || confirmDisabled}
        aria-busy={busy || undefined}
        onclick={confirm}
        >{#if busy}<Spinner size="xs" />{/if}{confirmLabel}</AlertDialogAction
      >
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
