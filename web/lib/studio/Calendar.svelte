<script lang="ts" module>
  import type { DateValue } from "@internationalized/date";
  import type { HTMLAttributes } from "svelte/elements";
  import {
    isDateMatched,
    type CalendarDisabled,
    type CalendarRange,
  } from "./calendar";

  type CalendarAttributes = Omit<
    HTMLAttributes<HTMLDivElement>,
    "style" | "class" | "children" | "placeholder" | "id"
  > & { id?: string };
  type CalendarCommonProps = CalendarAttributes & {
    /** The month on screen (any day in it); defaults to today's. Binds, so it also reports navigation. */
    month?: DateValue;
    numberOfMonths?: number;
    showOutsideDays?: boolean;
    /** `true` disables every day; a matcher disables the days it matches. */
    disabled?: CalendarDisabled;
    /** Move focus to the selected day, or today, when the calendar mounts. */
    initialFocus?: boolean;
    locale?: string;
    /** 0 is Sunday. */
    weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
    class?: string;
    ref?: HTMLElement | null;
  };

  export type CalendarProps = CalendarCommonProps &
    (
      | {
          mode?: "single";
          selected?: DateValue;
          onSelect?: (selected: DateValue | undefined) => void;
        }
      | {
          mode: "multiple";
          selected?: DateValue[];
          onSelect?: (selected: DateValue[]) => void;
        }
      | {
          mode: "range";
          selected?: CalendarRange;
          onSelect?: (selected: CalendarRange | undefined) => void;
        }
    );

  /** The caller's HTML attributes: what is left of the props without the calendar's own. */
  function calendarAttributes({
    mode: _mode,
    onSelect: _onSelect,
    numberOfMonths: _numberOfMonths,
    showOutsideDays: _showOutsideDays,
    disabled: _disabled,
    locale: _locale,
    weekStartsOn: _weekStartsOn,
    ...html
  }: CalendarProps): CalendarAttributes {
    return html;
  }

  /** The options that Bits UI takes in every mode. */
  const calendarOptions = ({
    numberOfMonths = 1,
    weekStartsOn = 0,
    showOutsideDays = true,
    disabled,
    locale = "en-US",
  }: CalendarProps) => ({
    numberOfMonths,
    weekStartsOn,
    weekdayFormat: "short" as const,
    disabled: disabled === true,
    isDateDisabled: (date: DateValue) => isDateMatched(date, disabled),
    disableDaysOutsideMonth: !showOutsideDays,
    locale,
  });
</script>

<script lang="ts">
  import {
    Calendar as CalendarPrimitive,
    RangeCalendar as RangeCalendarPrimitive,
    type Month,
  } from "bits-ui";
  import { tick, untrack } from "svelte";
  import {
    dayKey,
    firstMonth,
    focusDay,
    lastPicked,
    pickedDay,
    pickedDays,
    rangeValue,
    selectDay,
  } from "./calendar";
  import CalendarMonth from "./CalendarMonth.svelte";
  import { cn } from "./cn";

  /** Ported from @decocms/ui `Calendar` (react-day-picker) onto Bits UI: `mode` picks one day, several, or a range. */
  let {
    selected = $bindable(),
    month = $bindable(),
    ref = $bindable(null),
    initialFocus = false,
    class: className,
    ...props
  }: CalendarProps = $props();

  const attributes: CalendarAttributes = $derived(calendarAttributes(props));
  const shared = $derived(calendarOptions(props));

  if (month === undefined) month = untrack(() => firstMonth(selected));

  // react-day-picker's selection rules, applied here so a click never changes the month on screen.
  function select(date: DateValue) {
    if (props.disabled === true || isDateMatched(date, props.disabled)) return;
    const next = selectDay(props.mode, selected, date);
    selected = next;
    (props.onSelect as ((next: typeof selected) => void) | undefined)?.(next);
  }
  function moveOrPick(
    event: KeyboardEvent & { currentTarget: HTMLDivElement },
  ) {
    attributes.onkeydown?.(event);
    const asked = event.defaultPrevented ? null : dayKey(event);
    if (!asked) return;
    event.preventDefault();
    if ("pick" in asked) {
      select(asked.pick);
      return;
    }
    month = asked.go;
    void tick().then(() => focusDay(ref, asked.go));
  }
  // Bits UI moves the month to a newly selected day by handing that same object back; react-day-picker stays put.
  function setMonth(next: DateValue | undefined) {
    if (next === undefined || next === lastPicked(selected)) return;
    month = next;
  }
  // Bits UI's range calendar has no `initialFocus`, so the port moves focus itself.
  function focusRange() {
    if (props.mode === "range" && initialFocus)
      ref?.querySelector<HTMLElement>("[data-bits-day][data-focused]")?.focus();
  }
  $effect(() => untrack(focusRange));
</script>

{#snippet grids(months: Month<DateValue>[], weekdays: string[])}
  <div class="flex flex-col gap-2 md:flex-row">
    {#each months as shown, index (shown.value.toString())}
      <CalendarMonth
        {shown}
        {weekdays}
        first={index === 0}
        last={index === months.length - 1}
        range={props.mode === "range"}
        showOutsideDays={props.showOutsideDays ?? true}
        locale={shared.locale}
        onpick={select}
      />
    {/each}
  </div>
{/snippet}

{#if props.mode === "range"}
  <RangeCalendarPrimitive.Root
    bind:ref
    value={rangeValue(selected)}
    bind:placeholder={() => month, setMonth}
    data-slot="calendar"
    {...attributes}
    {...shared}
    onkeydown={moveOrPick}
    class={cn("p-3 leading-[1.5]", className)}
  >
    {#snippet children({ months, weekdays })}
      {@render grids(months, weekdays)}
    {/snippet}
  </RangeCalendarPrimitive.Root>
{:else if props.mode === "multiple"}
  <CalendarPrimitive.Root
    type="multiple"
    bind:ref
    value={pickedDays(selected)}
    bind:placeholder={() => month, setMonth}
    data-slot="calendar"
    {...attributes}
    {...shared}
    {initialFocus}
    onkeydown={moveOrPick}
    class={cn("p-3 leading-[1.5]", className)}
  >
    {#snippet children({ months, weekdays })}
      {@render grids(months, weekdays)}
    {/snippet}
  </CalendarPrimitive.Root>
{:else}
  <CalendarPrimitive.Root
    type="single"
    bind:ref
    value={pickedDay(selected)}
    bind:placeholder={() => month, setMonth}
    data-slot="calendar"
    {...attributes}
    {...shared}
    {initialFocus}
    onkeydown={moveOrPick}
    class={cn("p-3 leading-[1.5]", className)}
  >
    {#snippet children({ months, weekdays })}
      {@render grids(months, weekdays)}
    {/snippet}
  </CalendarPrimitive.Root>
{/if}
