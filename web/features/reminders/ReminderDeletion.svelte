<script lang="ts">
  import type { PanelProps, Reminder } from "../../app/panels";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import type { RowFocus } from "./rowFocus.svelte";
  import type { RemindersSession } from "./session";
  import { issueText, reminderLabel } from "./words";

  /** "Apagar este lembrete?": the question, the delete, and where the focus goes after it. */
  type Props = Pick<PanelProps, "vb" | "request"> & {
    session: RemindersSession;
    rowFocus: RowFocus;
  };
  let { vb, request, session, rowFocus }: Props = $props();
  const view = $derived(session.state.current);
  let deletion = $state<Reminder | null>(null),
    dialogOpen = $state(false);
  // Where the question came from: its button, and the rows at that time.
  let asked: { trigger: HTMLElement; order: readonly string[] } | null = null;

  export function ask(reminder: Reminder, trigger: HTMLElement) {
    deletion = reminder;
    asked = { trigger, order: rowFocus.order() };
    dialogOpen = true;
  }
  async function remove() {
    const reminder = deletion;
    if (!reminder) return;
    const confirmed = await session.mutate(reminder.id, "delete", request);
    if (confirmed && deletion?.id === reminder.id) dialogOpen = false;
  }
  const confirmRemove = () => void remove();
  /** Back to the button that asked, or to the neighbor of a row that left or is about to leave. */
  function returnFocus() {
    if (!asked || !deletion) return null;
    return rowFocus.stays(deletion.id)
      ? asked.trigger
      : rowFocus.after(deletion.id, asked.order);
  }
</script>

<ConfirmDialog
  bind:open={dialogOpen}
  title={vb.t("Apagar este lembrete?")}
  description={deletion ? reminderLabel(deletion) : undefined}
  confirmLabel={vb.t("Apagar lembrete")}
  cancelLabel={vb.t("Cancelar")}
  busy={!!(deletion && view.pending[deletion.id])}
  error={deletion
    ? issueText(
        vb.t,
        view.rowIssues[deletion.id],
        "Não deu para apagar o lembrete.",
      )
    : ""}
  onconfirm={confirmRemove}
  {returnFocus}
/>
