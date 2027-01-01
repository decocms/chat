<script lang="ts">
  import { untrack } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import ScheduleCalendar from "./ScheduleCalendar.svelte";
  import {
    chosenTime,
    dayAt,
    hourOf,
    pickerStart,
    whenText,
    zoneName,
  } from "./times";
  /** A day and an hour, in the person's own time zone, whose name it shows. A time that passed cannot be chosen. */
  let {
    t,
    locale,
    at,
    change = false,
    pending = false,
    problem = "",
    onconfirm,
  }: {
    t: ChatBridge["t"];
    locale: string;
    /** The time it has now; else it opens on tomorrow at 09:00. */
    at?: number;
    /** The new time of one that is scheduled: "Mudar", not "Programar". */
    change?: boolean;
    pending?: boolean;
    problem?: string;
    onconfirm: (at: number) => void;
  } = $props();
  const opened = Date.now();
  const start = untrack(() => (at && at > opened ? at : pickerStart(opened)));
  let now = $state(opened);
  let day = $state.raw(dayAt(start)),
    time = $state.raw(hourOf(start));
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1_000);
    return () => clearInterval(timer);
  });
  // NaN while the field has no whole time: neither ahead nor past.
  const chosen = $derived(chosenTime(day, time));
  const confirmText = () => {
    if (chosen > now)
      return t(change ? "Mudar para {when}" : "Programar para {when}", {
        when: whenText(chosen, now, locale, t),
      });
    return t(change ? "Mudar" : "Programar");
  };
  const confirm = () => {
    now = Date.now();
    if (pending) return;
    if (chosen > now) onconfirm(chosen);
  };
  const confirmOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    confirm();
  };
</script>

<div data-schedule-picker class="flex flex-col">
  <ScheduleCalendar bind:day {now} {locale} {t} />
  <div class="mt-3 mb-4 flex items-center gap-3 text-xs">
    <Input
      type="time"
      aria-label={t("Hora")}
      required
      bind:value={time}
      class="w-auto shrink-0 tabular-nums dark:scheme-dark [@media(prefers-color-scheme:dark)]:[:root:not([data-theme])_&]:scheme-dark max-md:h-11"
      onkeydown={confirmOnEnter}
    />
    <span
      role="status"
      data-schedule-note
      class={chosen <= now || problem
        ? "text-destructive-text"
        : "text-muted-foreground"}
      >{chosen <= now
        ? t("Esse horário já passou")
        : problem || zoneName(locale, now)}</span
    >
  </div>
  <!-- One line while it is off, so the button does not jump. -->
  <Button
    data-schedule-confirm
    disabled={!(chosen > now) || pending}
    aria-busy={pending || undefined}
    class="h-9 w-full disabled:bg-input disabled:text-muted-foreground disabled:opacity-100 max-md:h-11 max-md:text-base"
    onclick={confirm}>{confirmText()}</Button
  >
</div>
