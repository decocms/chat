<script lang="ts">
  import type { Option } from "./multi-select";
  import MultiSelectList from "./MultiSelectList.svelte";
  import MultiSelectSummary from "./MultiSelectSummary.svelte";
  import Popover from "./Popover.svelte";
  import PopoverContent from "./PopoverContent.svelte";
  import PopoverTrigger from "./PopoverTrigger.svelte";
  import { cn } from "./cn";

  /** Ported from @decocms/ui `MultiSelect`. As there, the selection always follows `defaultValue`: update it from `onValueChange`. */
  let {
    options,
    onValueChange,
    defaultValue = [],
    placeholder = "Select items",
    maxCount = 3,
    modalPopover = false,
    class: className,
    disabled = false,
    onSearchChange,
  }: {
    options: Option[];
    onValueChange: (value: string[]) => void;
    defaultValue?: string[];
    placeholder?: string;
    /** Inert, as in React, where it set a duration on badges that carry no animation. */
    animation?: number;
    maxCount?: number;
    modalPopover?: boolean;
    class?: string;
    disabled?: boolean;
    /** When provided, disables client-side filtering and delegates search to the caller. */
    onSearchChange?: (term: string) => void;
  } = $props();

  let open = $state(false);
  const stayOpen = () => {
    open = true;
  };
</script>

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class={cn(
          "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 aria-invalid:bg-destructive/10 aria-invalid:shadow-[inset_0_0_0_1px_var(--vb-destructive)] flex h-[var(--vb-studio-control-height,2.25rem)] w-full max-w-xs cursor-pointer items-center justify-between gap-2 rounded-[var(--vb-studio-control-radius,0.625rem)] bg-[var(--vb-studio-input-background)] pr-3 pl-1.5 text-sm shadow-edge transition-[background-color,box-shadow] hover:bg-sidebar disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-subtle-foreground",
          className,
        )}
        {disabled}
      >
        <MultiSelectSummary
          {options}
          selected={defaultValue}
          {maxCount}
          {placeholder}
        />
      </button>
    {/snippet}
  </PopoverTrigger>
  <PopoverContent
    class="w-auto p-0 max-w-xs rounded-xl"
    align="start"
    preventScroll={modalPopover}
  >
    <MultiSelectList
      {options}
      selected={defaultValue}
      onchange={onValueChange}
      onenter={stayOpen}
      {onSearchChange}
    />
  </PopoverContent>
</Popover>
