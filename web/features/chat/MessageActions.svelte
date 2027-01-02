<script lang="ts">
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import { backCloses } from "../phone-bar/backCloses.svelte";
  import ActionsBar from "./actions/ActionsBar.svelte";
  import ActionsSheet from "./actions/ActionsSheet.svelte";
  import {
    createMessageActions,
    type MessageActionsProps,
  } from "./actions/controller.svelte";
  import CopyIssue from "./actions/CopyIssue.svelte";
  import HistoryDialog from "./actions/HistoryDialog.svelte";
  /** What you can do with a message: the hover bar with its ⋯ menu, the phone's sheet, and the dialogs they open. */
  const props: MessageActionsProps = $props();
  const acting = createMessageActions(() => props);
  const { copy, removal } = acting;
  backCloses(
    () => props.sheet,
    () => props.setSheet(false),
  );
  backCloses(
    () => removal.asking,
    () => removal.setAsking(false),
  );
  backCloses(
    () => acting.showingHistory,
    () => acting.setShowingHistory(false),
  );
</script>

<div data-message-actions data-chat-hover-only class="contents">
  <ActionsBar
    {acting}
    message={props.message}
    canReact={props.canReact}
    me={props.me}
    vb={props.vb}
  />
  <!-- The button shows it (✓ and its tooltip): this is for screen readers. -->
  {#if copy.copied}<span role="status" class="sr-only"
      >{props.vb.t("Copiado")}</span
    >{/if}
  {#if copy.issue}<div
      class="mt-1 flex flex-wrap items-center justify-end gap-1"
    >
      <CopyIssue {copy} vb={props.vb} />
    </div>{/if}
</div>
<ActionsSheet
  {acting}
  messageId={props.message.id}
  canReact={props.canReact}
  open={props.sheet}
  setOpen={props.setSheet}
  vb={props.vb}
/>
{#if props.canDelete}<ConfirmDialog
    bind:open={() => removal.asking, removal.setAsking}
    title={props.vb.t("Apagar mensagem?")}
    description={props.vb.t(
      'Ela some para todo mundo e fica "Mensagem apagada" no lugar. Só o dono da sala ainda vê o que ela dizia.',
    )}
    confirmLabel={props.vb.t("Apagar")}
    cancelLabel={props.vb.t("Cancelar")}
    busy={removal.busy}
    error={removal.error}
    onconfirm={removal.confirm}
  />{/if}
{#if props.history !== undefined}<HistoryDialog
    history={props.history}
    open={acting.showingHistory}
    setOpen={acting.setShowingHistory}
    vb={props.vb}
  />{/if}
