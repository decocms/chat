<script lang="ts">
  import {
    DateFormatter,
    getLocalTimeZone,
    type DateValue,
  } from "@internationalized/date";
  import {
    Calendar as CalendarPrimitive,
    RangeCalendar as RangeCalendarPrimitive,
    type Month,
  } from "bits-ui";
  import { cellClass, dayClass, monthButtonClass } from "./calendar";
  import Icon from "./Icon.svelte";

  /** One month of a Calendar: its name, the ways to the other months, and its days. */
  const props: {
    shown: Month<DateValue>;
    weekdays: string[];
    first: boolean;
    last: boolean;
    range: boolean;
    showOutsideDays: boolean;
    locale: string;
    onpick: (date: DateValue) => void;
  } = $props();

  const CAPTION = { month: "long", year: "numeric" } as const;
  const timeZone = getLocalTimeZone();
  const caption = $derived(new DateFormatter(props.locale, CAPTION));
  const Cell = $derived(
    props.range ? RangeCalendarPrimitive.Cell : CalendarPrimitive.Cell,
  );
  const Day = $derived(
    props.range ? RangeCalendarPrimitive.Day : CalendarPrimitive.Day,
  );
  const dayLook = (date: DateValue) =>
    dayClass(
      date,
      props.shown.value,
      props.range,
      props.showOutsideDays,
      timeZone,
    );
  const pick = (date: DateValue) => (event: MouseEvent) => {
    event.preventDefault();
    props.onpick(date);
  };
</script>

<div class="flex flex-col gap-4">
  <div class="relative flex w-full items-center justify-center pt-1">
    <div class="text-sm font-medium" aria-live="polite" role="presentation">
      {caption.format(props.shown.value.toDate(timeZone))}
    </div>
    <div class="flex items-center gap-1">
      {#if props.first}
        <CalendarPrimitive.PrevButton>
          {#snippet child({ props: button })}
            <button
              {...button}
              name="previous-month"
              aria-label="Go to previous month"
              class={monthButtonClass("left-1")}
            >
              <Icon icon="chevron-left" class="size-4" />
            </button>
          {/snippet}
        </CalendarPrimitive.PrevButton>
      {/if}
      {#if props.last}
        <CalendarPrimitive.NextButton>
          {#snippet child({ props: button })}
            <button
              {...button}
              name="next-month"
              aria-label="Go to next month"
              class={monthButtonClass("right-1")}
            >
              <Icon icon="chevron-right" class="size-4" />
            </button>
          {/snippet}
        </CalendarPrimitive.NextButton>
      {/if}
    </div>
  </div>
  <CalendarPrimitive.Grid class="w-full border-collapse space-x-1">
    <CalendarPrimitive.GridHead>
      <CalendarPrimitive.GridRow class="flex">
        {#each props.weekdays as weekday (weekday)}
          <CalendarPrimitive.HeadCell
            class="text-muted-foreground w-8 rounded-md text-[0.8rem] font-normal tabular-nums"
            >{weekday.slice(0, 2)}</CalendarPrimitive.HeadCell
          >
        {/each}
      </CalendarPrimitive.GridRow>
    </CalendarPrimitive.GridHead>
    <CalendarPrimitive.GridBody>
      {#each props.shown.weeks as week (week[0]?.toString())}
        <CalendarPrimitive.GridRow class="mt-2 flex w-full">
          {#each week as date (date.toString())}
            <Cell
              {date}
              month={props.shown.value}
              class={cellClass(props.range)}
            >
              <Day class={dayLook(date)} onclick={pick(date)} />
            </Cell>
          {/each}
        </CalendarPrimitive.GridRow>
      {/each}
    </CalendarPrimitive.GridBody>
  </CalendarPrimitive.Grid>
</div>
