<script lang="ts">
  import type { ScheduledItem } from "../../../shared/schedule";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import type { ScheduleDesk } from "./desk";
  import ScheduledEdit from "./ScheduledEdit.svelte";
  import ScheduledMessage from "./ScheduledMessage.svelte";

  /** A row of "Programadas": the message, its text in a field, or "Cancelada · Desfazer" while it can come back. */
  let {
    item,
    shown,
    when,
    cancelled,
    busy,
    editing = $bindable(),
    desk,
    t,
    onsave,
    oncancel,
  }: {
    item: ScheduledItem;
    /** The text as people read it. */
    shown: string;
    /** "amanhã, 09:00". */
    when: string;
    cancelled: boolean;
    busy: boolean;
    /** The id of the one whose text is in the field. */
    editing: string | null;
    desk: ScheduleDesk;
    t: ChatBridge["t"];
    onsave: (item: ScheduledItem, text: string) => void;
    oncancel: (item: ScheduledItem) => void;
  } = $props();
  const edit = () => (editing = item.id);
  const closeEdit = () => (editing = null);
  const save = (text: string) => onsave(item, text);
  const cancel = () => oncancel(item);
  const takeBack = () => void desk.undo();
</script>

<li
  data-scheduled={item.id}
  data-state={cancelled ? "cancelled" : item.state}
  class="border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0"
>
  {#if cancelled}<div
      class="flex items-center justify-between text-muted-foreground"
    >
      <span>{t("Cancelada")}</span><Button
        variant="outline"
        data-scheduled-undo
        class="max-md:after:absolute max-md:after:-inset-y-1.5 max-md:after:inset-x-0 max-md:after:content-['']"
        onclick={takeBack}>{t("Desfazer")}</Button
      >
    </div>{:else if editing === item.id}<ScheduledEdit
      {shown}
      {busy}
      {t}
      onsave={save}
      oncancel={closeEdit}
    />{:else}<ScheduledMessage
      {item}
      {shown}
      {when}
      {busy}
      {desk}
      {t}
      onedit={edit}
      oncancel={cancel}
    />{/if}
</li>
