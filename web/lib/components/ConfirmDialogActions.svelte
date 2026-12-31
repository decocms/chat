<script lang="ts">
  import AlertDialogAction from "../studio/AlertDialogAction.svelte";
  import AlertDialogCancel from "../studio/AlertDialogCancel.svelte";
  import AlertDialogFooter from "../studio/AlertDialogFooter.svelte";
  import Spinner from "../studio/Spinner.svelte";

  /** The two buttons of a ConfirmDialog. The action does not close the dialog: the caller does, when it is done. */
  let {
    confirmLabel,
    cancelLabel,
    busy = false,
    confirmDisabled = false,
    onconfirm,
    cancelButton = $bindable(null),
  }: {
    confirmLabel: string;
    cancelLabel: string;
    busy?: boolean;
    confirmDisabled?: boolean;
    onconfirm: () => void;
    /** Where the dialog puts the focus when it opens. */
    cancelButton?: HTMLElement | null;
  } = $props();
  function confirm(event: MouseEvent) {
    event.preventDefault();
    onconfirm();
  }
</script>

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
