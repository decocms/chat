<script lang="ts">
  import {
    formatDisplayDate,
    getDisplayValue,
    readDateText,
  } from "./date-time";
  import DateTimePicker from "./DateTimePicker.svelte";
  import Input from "./Input.svelte";
  import { cn } from "./cn";

  /** A date and time typed as "now-2d" or "2022-05-01 02:00:00", or picked from a calendar. `value` binds; `onChange` reports the same change. */
  let {
    value = $bindable(),
    onChange,
    id,
    placeholder = "now or now-2d",
    class: className,
    disabled,
    error,
  }: {
    value: string;
    onChange?: (value: string) => void;
    /** The text input's id, for a label. */
    id?: string;
    placeholder?: string;
    class?: string;
    disabled?: boolean;
    error?: string;
  } = $props();

  let inputValue = $state(getDisplayValue(value));
  let isFocused = false;
  let previousValue = value;

  // The text follows the value from outside, except while it is being typed in.
  $effect.pre(() => {
    if (value === previousValue) return;
    previousValue = value;
    if (!isFocused) inputValue = getDisplayValue(value);
  });

  function commit(next: string) {
    previousValue = next;
    value = next;
    onChange?.(next);
  }
  const startTyping = () => {
    isFocused = true;
  };
  function readText() {
    isFocused = false;
    const read = readDateText(inputValue.trim());
    if (read) commit(read.value);
    const shown = read ? read.shown : getDisplayValue(value);
    if (shown !== undefined) inputValue = shown;
  }
  function pick(date: Date) {
    inputValue = formatDisplayDate(date);
    commit(date.toISOString());
  }
</script>

<div class={cn("flex gap-1", className)}>
  <div class="relative flex-1">
    <Input
      {id}
      bind:value={inputValue}
      onfocus={startTyping}
      onblur={readText}
      {placeholder}
      {disabled}
      class={cn(
        "h-8 text-sm",
        error && "border-destructive focus-visible:ring-destructive",
      )}
    />
    {#if error}
      <p class="text-destructive-text mt-1 text-xs text-pretty">
        {error}
      </p>
    {/if}
  </div>
  <DateTimePicker {value} {disabled} onpick={pick} />
</div>
