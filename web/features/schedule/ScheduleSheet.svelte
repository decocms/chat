<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import type { ScheduledItem } from "../../../shared/schedule";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { studioType } from "../../lib/components/type";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import { cn } from "../../lib/studio/utils";
  import { failureText } from "../snackbar/model";
  import type { ScheduleDesk, ScheduleSheet } from "./desk";
  import ScheduledList from "./ScheduledList.svelte";
  import SchedulePicker from "./SchedulePicker.svelte";
  /** The list "Programadas" and the picker of a day and an hour: a dialog on a computer, a drawer on a phone. */
  let {
    desk,
    items,
    now,
    t,
    locale,
    show,
    onschedule,
    onclosed,
  }: {
    desk: ScheduleDesk;
    items: readonly ScheduledItem[];
    now: number;
    t: (text: string, vars?: Record<string, string | number>) => string;
    locale: string;
    show?: (text: string) => string;
    /** The picker of a new message: schedules what is in the composer. */
    onschedule: (at: number) => Promise<string | null>;
    /** Nothing is open any more: the focus goes back to the field. */
    onclosed: () => void;
  } = $props();
  const view = untrack(() => desk.state),
    phone = new MediaQuery(MOBILE_QUERY);
  let editing = $state<string | null>(null),
    pending = $state(false),
    refused = $state(""),
    body = $state<HTMLElement | null>(null);
  const open = $derived($view.sheet !== null);
  // What closes is drawn until it is gone.
  let last: ScheduleSheet | null = null;
  const sheet = $derived((last = $view.sheet ?? last));
  $effect(() => {
    if (!open) return;
    editing = null;
    return registerDialog(() => desk.closeAll());
  });
  $effect(() => {
    void sheet;
    refused = "";
  });
  const problem = $derived(
    $view.problem
      ? t(failureText($view.problem.reason, $view.problem.action))
      : refused,
  );
  const title = $derived(
    sheet?.kind === "list"
      ? t("Programadas")
      : t(sheet?.item ? "Mudar horário" : "Programar envio"),
  );
  function close(next: boolean) {
    if (next || !open) return;
    if (!phone.current) {
      // Esc ends the edit first, then goes from an item's time back to the list.
      if (editing) editing = null;
      else desk.close();
      return;
    }
    // A finger already took the drawer away: the list comes up again as a new one.
    const back = sheet?.kind === "when" && !!sheet.item;
    desk.closeAll();
    if (back) setTimeout(() => desk.open({ kind: "list" }), 0);
  }
  async function confirm(at: number) {
    if (pending || sheet?.kind !== "when") return;
    pending = true;
    if (sheet.item) {
      if (await desk.retime(sheet.item, at)) desk.close();
    } else {
      const reason = await onschedule(at);
      if (reason === null) desk.close();
      else refused = reason;
    }
    pending = false;
  }
  // What opens has the focus: the picker takes it itself, the list has it whole (nothing of it is pressed by Enter).
  const focus = (event: Event) => {
    event.preventDefault();
    if (sheet?.kind === "list") body?.focus();
  };
  $effect(() => {
    if (open && sheet?.kind === "list") body?.focus();
  });
  const back = (event: Event) => {
    event.preventDefault();
    // On a phone the field would open the keyboard.
    if (!phone.current) onclosed();
  };
</script>

{#snippet inside()}
  <div
    bind:this={body}
    data-schedule-sheet={sheet?.kind}
    tabindex="-1"
    class="min-w-0 outline-none"
  >
    {#if sheet?.kind === "list"}<ScheduledList
        {t}
        {locale}
        {now}
        {items}
        undo={$view.undo}
        busy={$view.busy}
        {problem}
        {show}
        bind:editing
        onsave={(item, text) => desk.edit(item, text)}
        onretime={(item) => desk.open({ kind: "when", item })}
        onsend={(item) => void desk.sendNow(item)}
        oncancel={(item) => desk.cancel(item)}
        onundo={() => void desk.undo()}
      />{:else if sheet}<SchedulePicker
        {t}
        {locale}
        at={sheet.item?.state === "failed" ? undefined : sheet.item?.at}
        change={!!sheet.item}
        {pending}
        {problem}
        onconfirm={(at) => void confirm(at)}
      />{/if}
  </div>
{/snippet}
{#snippet heading()}
  <DialogTitle
    class="flex min-h-7 items-center gap-1.5 pr-8 text-base font-semibold tracking-normal max-md:pr-0"
    >{title}{#if sheet?.kind === "list"}<span
        role="img"
        aria-label={t("Só você vê")}
        title={t("Só você vê")}
        class="text-muted-foreground"><Icon icon="lock-01" size={14} /></span
      >{/if}</DialogTitle
  >
{/snippet}

{#if phone.current}<Drawer bind:open={() => open, close}>
    <DrawerContent
      side="bottom"
      closeLabel={t("Fechar")}
      data-schedule-dialog
      class={cn(studioType, "gap-4 overflow-y-auto px-4 pb-1 text-sm")}
      onOpenAutoFocus={focus}
      onCloseAutoFocus={back}
    >
      {@render heading()}{@render inside()}
    </DrawerContent>
  </Drawer>{:else}<Dialog bind:open={() => open, close}>
    <DialogContent
      closeLabel={t("Fechar")}
      data-schedule-dialog
      preventScroll={false}
      onOpenAutoFocus={focus}
      onCloseAutoFocus={back}
      class={cn(
        studioType,
        "flex max-h-[90dvh] flex-col gap-4 overflow-auto p-5 text-sm text-foreground",
        sheet?.kind === "list" ? "md:max-w-115" : "md:max-w-82",
      )}
    >
      {@render heading()}{@render inside()}
    </DialogContent>
  </Dialog>{/if}
