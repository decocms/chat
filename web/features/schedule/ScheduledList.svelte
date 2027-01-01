<script lang="ts">
  import { tick } from "svelte";
  import type { ScheduledItem } from "../../../shared/schedule";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { DeskState, ScheduleDesk } from "./desk";
  import { withUndo } from "./rows";
  import ScheduledRow from "./ScheduledRow.svelte";
  import { whenText } from "./times";
  /** Your scheduled messages of this thread. */
  let {
    t,
    locale,
    now,
    items,
    state: view,
    show,
    editing = $bindable(),
    desk,
  }: {
    t: ChatBridge["t"];
    locale: string;
    now: number;
    items: readonly ScheduledItem[];
    state: DeskState;
    /** The text as people read it: a mention link is its @name. */
    show: (text: string) => string;
    /** The one whose text is in the field. */
    editing: string | null;
    desk: ScheduleDesk;
  } = $props();
  let list = $state.raw<HTMLElement | null>(null);
  const rows = $derived(withUndo(items, view.undo));
  // From the list: the row that had the focus can be a new one when the room answers.
  const focusOn = async (selector: string) => {
    await tick();
    list?.querySelector<HTMLElement>(selector)?.focus();
  };
  async function save(item: ScheduledItem, text: string) {
    if (view.busy.has(item.id)) return;
    // As the chat's own edit: you edit what you see, and the room links the @names again when it sends.
    if (
      text !== show(item.text) &&
      !(await desk.edit(item, text.trim())) // raw-text: your own text, as you typed it
    )
      return;
    editing = null;
    await focusOn(`[data-scheduled="${item.id}"] button`);
  }
  async function cancel(item: ScheduledItem) {
    if (await desk.cancel(item)) await focusOn("[data-scheduled-undo]");
  }
</script>

{#if !rows.length}<p class="m-0 text-muted-foreground">
    {t("Nada programado")}
  </p>{:else}<ul bind:this={list} class="m-0 flex list-none flex-col p-0">
    {#each rows as item (item.id)}<ScheduledRow
        {item}
        shown={show(item.text)}
        when={whenText(item.at, now, locale, t)}
        cancelled={item.id === view.undo?.id}
        busy={view.busy.has(item.id)}
        bind:editing
        {desk}
        {t}
        onsave={save}
        oncancel={cancel}
      />{/each}
  </ul>{/if}
