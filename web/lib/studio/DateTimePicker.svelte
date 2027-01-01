<script lang="ts">
  import type { DateValue } from "@internationalized/date";
  import Button from "./Button.svelte";
  import Calendar from "./Calendar.svelte";
  import {
    clockTime,
    currentDate,
    toCalendarDate,
    withDay,
    withTime,
  } from "./date-time";
  import Icon from "./Icon.svelte";
  import Input from "./Input.svelte";
  import Popover from "./Popover.svelte";
  import PopoverContent from "./PopoverContent.svelte";
  import PopoverTrigger from "./PopoverTrigger.svelte";

  /** The calendar button of a DateTimeInput: a day, which closes it, and a time. */
  let {
    value,
    disabled,
    onpick,
  }: {
    value: string;
    disabled?: boolean;
    onpick: (date: Date) => void;
  } = $props();

  const timeId = $props.id();
  let open = $state(false);
  let content = $state.raw<HTMLElement | null>(null);
  const date = $derived(currentDate(value));

  function pickDay(day: DateValue | undefined) {
    if (day) onpick(withDay(currentDate(value), day));
    open = false;
  }
  function pickTime(event: Event & { currentTarget: HTMLInputElement }) {
    onpick(withTime(currentDate(value), event.currentTarget.value));
  }
  // Bits UI would focus the first button; react-day-picker's `initialFocus` puts focus on the day.
  function focusDay(event: Event) {
    event.preventDefault();
    content
      ?.querySelector<HTMLElement>(
        "[data-bits-day][data-focused]:not([data-outside-month])",
      )
      ?.focus();
  }
</script>

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="outline"
        size="icon"
        class="h-8 w-8 shrink-0"
        {disabled}
      >
        <Icon icon="calendar" class="h-4 w-4" />
      </Button>
    {/snippet}
  </PopoverTrigger>
  <PopoverContent
    bind:ref={content}
    class="w-auto p-0"
    align="end"
    onOpenAutoFocus={focusDay}
  >
    <Calendar
      mode="single"
      selected={toCalendarDate(date)}
      onSelect={pickDay}
    />
    <div class="border-border border-t p-3">
      <label for={timeId} class="text-muted-foreground mb-1.5 block text-xs"
        >Time</label
      >
      <Input
        id={timeId}
        type="time"
        value={clockTime(date)}
        oninput={pickTime}
        class="h-8 text-sm"
      />
    </div>
  </PopoverContent>
</Popover>
