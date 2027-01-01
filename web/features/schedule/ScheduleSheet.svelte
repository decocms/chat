<script lang="ts">
  import { untrack } from "svelte";
  import type { ScheduledItem } from "../../../shared/schedule";
  import type { ChatBridge } from "../../app/chatTypes";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ScheduleDesk } from "./desk";
  import { createOpening } from "./opening.svelte";
  import ScheduledList from "./ScheduledList.svelte";
  import ScheduleFrame from "./ScheduleFrame.svelte";
  import SchedulePicker from "./SchedulePicker.svelte";
  import { createTiming } from "./timing.svelte";
  import { problemText } from "./rows";
  /** The list "Programadas" and the picker of a day and an hour: a dialog on a computer, a drawer on a phone. */
  let {
    desk,
    items,
    now,
    t,
    locale,
    show = (text) => text,
    onschedule,
    onclosed,
  }: {
    desk: ScheduleDesk;
    items: readonly ScheduledItem[];
    now: number;
    t: ChatBridge["t"];
    locale: string;
    show?: (text: string) => string;
    /** The picker of a new message: schedules what is in the composer. */
    onschedule: (at: number) => Promise<string | null>;
    /** Nothing is open any more: the focus goes back to the field. */
    onclosed: () => void;
  } = $props();
  const view = untrack(() => desk.state);
  let body = $state.raw<HTMLElement | null>(null);
  const opening = createOpening(() => ({ desk, sheet: $view.sheet }));
  const sheet = $derived(opening.sheet);
  const timing = createTiming(() => ({ desk, sheet, onschedule }));
  const problem = $derived(problemText($view, t) || timing.refused);
  // What opens has the focus: the picker takes it itself, the list has it whole (nothing of it is pressed by Enter).
  const focus = (event: Event) => {
    event.preventDefault();
    if (sheet?.kind === "list") body?.focus();
  };
  $effect(() => {
    if (opening.open && sheet?.kind === "list") body?.focus();
  });
</script>

<ScheduleFrame
  open={opening.open}
  wide={sheet?.kind === "list"}
  {t}
  onback={opening.stepBack}
  ondrop={opening.dropped}
  onopened={focus}
  {onclosed}
>
  <DialogTitle
    class="flex min-h-7 items-center gap-1.5 pr-8 text-base font-semibold tracking-normal max-md:pr-0"
    >{#if sheet?.kind === "list"}{t("Programadas")}<span
        role="img"
        aria-label={t("Só você vê")}
        title={t("Só você vê")}
        class="text-muted-foreground"><Icon icon="lock-01" size={14} /></span
      >{:else}{t(
        sheet?.item ? "Mudar horário" : "Programar envio",
      )}{/if}</DialogTitle
  >
  <div
    bind:this={body}
    data-schedule-sheet={sheet?.kind}
    tabindex="-1"
    class="min-w-0 outline-none"
  >
    {#if sheet?.kind === "list"}{#if problem}<p
          role="alert"
          data-schedule-problem
          class="m-0 mb-3 text-destructive-text"
        >
          {problem}
        </p>{/if}<ScheduledList
        {t}
        {locale}
        {now}
        {items}
        state={$view}
        {show}
        bind:editing={opening.editing}
        {desk}
      />{:else if sheet}<SchedulePicker
        {t}
        {locale}
        at={sheet.item?.state === "failed" ? undefined : sheet.item?.at}
        change={!!sheet.item}
        pending={timing.pending}
        {problem}
        onconfirm={timing.confirm}
      />{/if}
  </div>
</ScheduleFrame>
