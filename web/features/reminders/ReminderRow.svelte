<script lang="ts">
  import type { PanelBridge, Reminder } from "../../app/panels";
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import type { RemindersState } from "./session";
  import type { ReminderActions } from "./types";
  import { issueText, nextText, ownerText, reminderLabel } from "./words";

  /** One reminder of the room: its text (closed until you open it), its switch, "Editar" and "Apagar lembrete". */
  let {
    reminder,
    view,
    vb,
    opened,
    actions,
  }: {
    reminder: Reminder;
    view: RemindersState;
    vb: PanelBridge;
    opened: boolean;
    actions: ReminderActions;
  } = $props();
  const ids = $props.id();
  const pending = $derived(view.pending[reminder.id]);
  const issue = $derived(view.rowIssues[reminder.id]);
  const disclose = () => actions.disclose(reminder.id);
  const edit = () => actions.edit(reminder);
  const remove = (event: { currentTarget: HTMLElement }) =>
    actions.remove(reminder, event.currentTarget);
</script>

<Card class="space-y-3 p-4" data-rem-row={reminder.id}>
  <div class="flex items-start gap-2">
    <button
      type="button"
      data-rem-open={reminder.id}
      aria-expanded={opened}
      aria-controls={`${ids}-content`}
      aria-labelledby={`${ids}-label`}
      onclick={disclose}
      class="flex min-w-0 flex-1 items-start gap-2 rounded-control border-0 bg-transparent p-1 text-left font-sans text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon
        icon={opened ? "chevron-down" : "chevron-right"}
        size={16}
        class="mt-0.5 shrink-0 text-muted-foreground"
      />
      <span id={`${ids}-label`} class="min-w-0 space-y-1"
        ><span class="block break-words font-medium"
          >{reminderLabel(reminder)}</span
        ><span class="block text-xs leading-5 text-muted-foreground"
          >{#if !reminder.error}{reminder.every ||
              reminder.cron ||
              ""}{nextText(vb, reminder)} ·
          {/if}{ownerText(vb, reminder)}</span
        ></span
      >
    </button>
  </div>
  {#if reminder.error}<p
      role="status"
      class="m-0 flex items-start gap-2 whitespace-pre-wrap text-sm text-destructive-text"
    >
      <Icon icon="alert-triangle" size={16} />{vb.t(
        "Não deu para agendar este lembrete.",
      )}
    </p>{/if}
  <pre
    hidden={!opened}
    id={`${ids}-content`}
    class="m-0 whitespace-pre-wrap break-words rounded-control bg-muted p-3 font-mono text-xs leading-5">{reminder.text}</pre>
  <div class="flex flex-wrap items-center justify-between gap-2">
    <Label class="flex items-center gap-2">
      <Switch
        data-rem-on={reminder.id}
        bind:checked={
          () => reminder.enabled,
          (desired) => actions.enable(reminder.id, desired)
        }
        disabled={!!reminder.error || !!pending}
      />{vb.t("Ligado")}
    </Label>
    <div class="flex flex-wrap gap-2">
      {#if reminder.name}<Button
          variant="ghost"
          size="sm"
          data-rem-edit={reminder.id}
          onclick={edit}>{vb.t("Editar")}</Button
        >{/if}<Button
        variant="ghost"
        size="sm"
        data-rem-del={reminder.id}
        disabled={!!pending}
        onclick={remove}>{vb.t("Apagar lembrete")}</Button
      >
    </div>
  </div>
  {#if pending}<p role="status" class="m-0 text-xs text-muted-foreground">
      {vb.t("Aguardando confirmação…")}
    </p>{/if}
  {#if issue}<p
      role="alert"
      class="m-0 whitespace-pre-wrap text-sm text-destructive-text"
    >
      {issueText(vb.t, issue, "Não deu para mudar o lembrete.")}
    </p>{/if}
</Card>
