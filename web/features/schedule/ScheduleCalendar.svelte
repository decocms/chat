<script lang="ts" module>
  /** The column of the month's first day, from Sunday. */
  const START = [
    "col-start-1",
    "col-start-2",
    "col-start-3",
    "col-start-4",
    "col-start-5",
    "col-start-6",
    "col-start-7",
  ];
  /** How many days each arrow moves. */
  const STEPS: Record<string, number | undefined> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
  };
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import {
    dayAt,
    dayName,
    monthDays,
    monthName,
    monthOf,
    weekNames,
  } from "./times";

  /** One month of days, with the arrows of the keyboard. A day that passed cannot be chosen. */
  let {
    day = $bindable(),
    now,
    locale,
    t,
  }: {
    /** Midnight of the chosen day. */
    day: number;
    now: number;
    locale: string;
    t: ChatBridge["t"];
  } = $props();
  let grid = $state.raw<HTMLElement | null>(null);
  let month = $state(untrack(() => monthOf(day)));
  const focusDay = () =>
    grid?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
  $effect(() => untrack(focusDay));
  const days = $derived(monthDays(month, now));
  // The one day that Tab reaches: the chosen one, else the first that can be.
  const reach = $derived(
    days.some((one) => one.at === day)
      ? day
      : (days.find((one) => !one.past)?.at ?? day),
  );
  function choose(next: number) {
    day = next;
    month = monthOf(next);
  }
  const chooseDay = (at: number) => () => choose(at);
  const moveFrom = (at: number) => async (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    choose(Math.max(dayAt(now), dayAt(at, step)));
    await tick();
    focusDay();
  };
  const showPrevious = () => {
    month = monthOf(month, -1);
  };
  const showNext = () => {
    month = monthOf(month, 1);
  };
</script>

<div class="mb-2 flex items-center justify-between">
  <IconButton
    label={t("Mês anterior")}
    size="icon"
    class="max-md:size-11"
    disabled={month <= monthOf(now)}
    onclick={showPrevious}><Icon icon="chevron-left" size={16} /></IconButton
  >
  <span data-schedule-month aria-live="polite" class="font-medium"
    >{monthName(locale, month)}</span
  >
  <IconButton
    label={t("Próximo mês")}
    size="icon"
    class="max-md:size-11"
    onclick={showNext}><Icon icon="chevron-right" size={16} /></IconButton
  >
</div>
<div
  bind:this={grid}
  class="grid grid-cols-7 justify-items-center gap-y-0.5 tabular-nums"
>
  {#each weekNames(locale) as name, i (i)}<span
      aria-hidden="true"
      class="text-xs leading-6 text-muted-foreground">{name}</span
    >{/each}
  {#each days as one (one.at)}<button
      type="button"
      data-schedule-day={one.day}
      aria-pressed={one.at === day}
      aria-current={one.today ? "date" : undefined}
      aria-label={dayName(locale, one.at)}
      disabled={one.past}
      tabindex={one.at === reach ? 0 : -1}
      class={[
        one.day === 1 && START[one.week],
        "size-8.5 cursor-pointer rounded-full border-0 p-0 text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:cursor-default disabled:bg-transparent disabled:text-subtle-foreground disabled:opacity-60 aria-pressed:bg-primary aria-pressed:text-primary-foreground max-md:h-10 max-md:w-11 max-md:max-w-full max-md:text-base",
        one.today ? "bg-accent" : "bg-transparent",
      ]}
      onclick={chooseDay(one.at)}
      onkeydown={moveFrom(one.at)}>{one.day}</button
    >{/each}
</div>
