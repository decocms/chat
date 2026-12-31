<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import {
    chosenTime,
    dayAt,
    hourOf,
    monthDays,
    monthOf,
    pickerStart,
    upperFirst,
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
    t: (text: string, vars?: Record<string, string | number>) => string;
    locale: string;
    /** The time it has now; else it opens on tomorrow at 09:00. */
    at?: number;
    /** The new time of one that is scheduled: "Mudar", not "Programar". */
    change?: boolean;
    pending?: boolean;
    problem?: string;
    onconfirm: (at: number) => void;
  } = $props();
  let now = $state(Date.now()),
    grid = $state<HTMLElement | null>(null);
  const start = untrack(() => (at && at > now ? at : pickerStart(now)));
  let day = $state(dayAt(start)),
    time = $state(hourOf(start)),
    month = $state(monthOf(start));
  const focusDay = () =>
    grid?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
  onMount(() => {
    focusDay();
    const timer = setInterval(() => (now = Date.now()), 1_000);
    return () => clearInterval(timer);
  });
  const days = $derived(monthDays(month, now));
  const today = $derived(dayAt(now));
  const chosen = $derived(chosenTime(day, time)),
    ok = $derived(chosen > now),
    past = $derived(chosen <= now);
  // The one day that Tab reaches: the chosen one, else the first that can be.
  const reach = $derived(
    days.some((one) => one.at === day)
      ? day
      : (days.find((one) => !one.past)?.at ?? day),
  );
  const START = [
    "col-start-1",
    "col-start-2",
    "col-start-3",
    "col-start-4",
    "col-start-5",
    "col-start-6",
    "col-start-7",
  ];
  const format = (value: number, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(value);
  // The narrow names of a week that starts on a Sunday (4 January 2026).
  const week = $derived(
    START.map((_, i) =>
      format(new Date(2026, 0, 4 + i).getTime(), { weekday: "narrow" }),
    ),
  );
  function choose(next: number) {
    day = next;
    month = monthOf(next);
  }
  const STEPS: Record<string, number | undefined> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
  };
  async function keydown(event: KeyboardEvent, from: number) {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    choose(Math.max(today, dayAt(from, step)));
    await tick();
    focusDay();
  }
  const confirm = () => {
    now = Date.now();
    if (chosen > now && !pending) onconfirm(chosen);
  };
</script>

<div data-schedule-picker class="flex flex-col">
  <div class="mb-2 flex items-center justify-between">
    <IconButton
      label={t("Mês anterior")}
      size="icon"
      class="max-md:size-11"
      disabled={month <= monthOf(now)}
      onclick={() => (month = monthOf(month, -1))}
      ><Icon icon="chevron-left" size={16} /></IconButton
    >
    <span data-schedule-month aria-live="polite" class="font-medium"
      >{upperFirst(format(month, { month: "long", year: "numeric" }))}</span
    >
    <IconButton
      label={t("Próximo mês")}
      size="icon"
      class="max-md:size-11"
      onclick={() => (month = monthOf(month, 1))}
      ><Icon icon="chevron-right" size={16} /></IconButton
    >
  </div>
  <div
    bind:this={grid}
    class="grid grid-cols-7 justify-items-center gap-y-0.5 tabular-nums"
  >
    {#each week as name, i (i)}<span
        aria-hidden="true"
        class="text-xs leading-6 text-muted-foreground">{name}</span
      >{/each}
    {#each days as one (one.at)}<button
        type="button"
        data-schedule-day={one.day}
        aria-pressed={one.at === day}
        aria-current={one.today ? "date" : undefined}
        aria-label={format(one.at, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
        disabled={one.past}
        tabindex={one.at === reach ? 0 : -1}
        class={[
          one.day === 1 && START[one.week],
          "size-8.5 cursor-pointer rounded-full border-0 p-0 text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:cursor-default disabled:bg-transparent disabled:text-subtle-foreground disabled:opacity-60 aria-pressed:bg-primary aria-pressed:text-primary-foreground max-md:h-10 max-md:w-11 max-md:max-w-full max-md:text-base",
          one.today ? "bg-accent" : "bg-transparent",
        ]}
        onclick={() => choose(one.at)}
        onkeydown={(event) => void keydown(event, one.at)}>{one.day}</button
      >{/each}
  </div>
  <div class="mt-3 mb-4 flex items-center gap-3 text-xs">
    <Input
      type="time"
      aria-label={t("Hora")}
      required
      bind:value={time}
      class="w-auto shrink-0 tabular-nums dark:scheme-dark [@media(prefers-color-scheme:dark)]:[:root:not([data-theme])_&]:scheme-dark max-md:h-11"
      onkeydown={(event: KeyboardEvent) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        confirm();
      }}
    />
    <span
      role="status"
      data-schedule-note
      class={past || problem
        ? "text-destructive-text"
        : "text-muted-foreground"}
      >{past
        ? t("Esse horário já passou")
        : problem || zoneName(locale, now)}</span
    >
  </div>
  <!-- One line while it is off, so the button does not jump. -->
  <Button
    data-schedule-confirm
    disabled={!ok || pending}
    aria-busy={pending || undefined}
    class="h-9 w-full disabled:bg-input disabled:text-muted-foreground disabled:opacity-100 max-md:h-11 max-md:text-base"
    onclick={confirm}
    >{ok
      ? t(change ? "Mudar para {when}" : "Programar para {when}", {
          when: whenText(chosen, now, locale, t),
        })
      : t(change ? "Mudar" : "Programar")}</Button
  >
</div>
