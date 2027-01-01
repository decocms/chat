<script lang="ts">
  import { untrack } from "svelte";
  import type { PanelProps, Reminder } from "../../app/panels";
  import { createRoomApi } from "../../app/transport";
  import { createRemindersSession } from "./session";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import PaneHeader from "../../lib/components/PaneHeader.svelte";
  import { paneIcons } from "../documents/paneIcons";
  import ReminderForm from "./ReminderForm.svelte";
  import ReminderRow from "./ReminderRow.svelte";
  import type { ReminderActions } from "./types";
  import { createRowFocus } from "./rowFocus";
  import { issueText, reminderLabel } from "./words";
  type Props = Pick<PanelProps, "room" | "vb" | "request" | "ask">;
  let { room, vb, request, ask }: Props = $props();
  const session = untrack(() => createRemindersSession(room.id));
  const view = $derived(session.state.current);
  const NONE: Reminder[] = [];
  let opened = $state<string[]>([]),
    deletion = $state<Reminder | null>(null),
    dialogOpen = $state(false);
  // Where the question came from: its button, and the rows at that time.
  let asked: { trigger: HTMLElement; order: string[] } | null = null;
  let panelRoot = $state.raw<HTMLElement | null>(null),
    newTrigger = $state.raw<HTMLElement | null>(null),
    textInput = $state.raw<HTMLTextAreaElement | null>(null);
  const list = $derived(room.reminders || NONE);
  const ids = $derived(list.map((reminder) => reminder.id));
  const rowFocus = createRowFocus(() => ({
    panel: panelRoot,
    ids,
    leaving: (id) => view.pending[id]?.kind === "delete",
  }));
  $effect.pre(() => void rowFocus.follow());
  $effect(() => session.sync(list));
  $effect(() => () => session.dispose());
  function open(draft: { name: string; text: string; fixed?: boolean }) {
    session.open(draft);
    queueMicrotask(() => textInput?.focus());
  }
  const openNew = () => open({ name: "", text: "" });
  const save = () => void session.save(createRoomApi(room.id).uploadFile);
  function cancel() {
    session.cancel();
    queueMicrotask(() => newTrigger?.focus());
  }
  const actions: ReminderActions = {
    disclose(id) {
      opened = opened.includes(id)
        ? opened.filter((value) => value !== id)
        : [...opened, id];
    },
    enable: (id, on) => void session.mutate(id, "enable", request, on),
    edit: ({ name, text }) => open({ name: name!, text, fixed: true }),
    remove(reminder, trigger) {
      deletion = reminder;
      asked = { trigger, order: ids };
      dialogOpen = true;
    },
  };
  async function remove() {
    const reminder = deletion;
    if (!reminder) return;
    const confirmed = await session.mutate(reminder.id, "delete", request);
    if (confirmed && deletion?.id === reminder.id) dialogOpen = false;
  }
  const confirmRemove = () => void remove();
  /** Back to the button that asked, or to the neighbor of a row that left or is about to leave. */
  function returnFocus() {
    if (!asked || !deletion) return panelRoot;
    return rowFocus.stays(deletion.id)
      ? asked.trigger
      : rowFocus.after(deletion.id, asked.order);
  }
</script>

<section
  bind:this={panelRoot}
  tabindex="-1"
  data-reminders-panel
  class="space-y-4 p-4 font-sans text-sm text-foreground"
>
  {#snippet newButton()}<Button
      id="remNew"
      bind:ref={newTrigger}
      onclick={openNew}
      ><Icon icon="plus" size={16} />{vb.t("Novo lembrete")}</Button
    >{/snippet}
  <PaneHeader
    title={vb.t("Lembretes")}
    count={list.length}
    description={list.length
      ? vb.t(
          "Quando o lembrete roda, o chat publica o texto aqui para seu agent.",
        )
      : undefined}
    action={list.length && !view.draft ? newButton : undefined}
  />
  {#if view.draft}
    <ReminderForm
      {session}
      draft={view.draft}
      {vb}
      onsave={save}
      oncancel={cancel}
      bind:textInput
    />
  {/if}
  <div class="space-y-3">
    {#each list as reminder (reminder.id)}
      <ReminderRow
        {reminder}
        {view}
        {vb}
        opened={opened.includes(reminder.id)}
        {actions}
      />
    {:else}{#if !view.draft}<PaneEmpty
          icon={paneIcons.reminders}
          title={vb.t("Nenhum lembrete ainda")}
          description={vb.t(
            "Algo que roda num horário. Na hora, o chat posta o texto na sala e seu Claude faz.",
          )}
          action={newButton}
          ask={vb.t(
            "Todo dia útil às 8h, posta um resumo do que mudou nesta sala.",
          )}
          askLabel={vb.t("Peça pro seu Claude")}
          onask={ask}
        />{/if}{/each}
  </div>
</section>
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
