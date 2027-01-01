<script lang="ts">
  import type { Snippet } from "svelte";
  import { optionOf, type ComboboxOption } from "./combobox";
  import ComboboxList from "./ComboboxList.svelte";
  import ComboboxTrigger from "./ComboboxTrigger.svelte";
  import Popover from "./Popover.svelte";
  import PopoverContent from "./PopoverContent.svelte";
  import PopoverTrigger from "./PopoverTrigger.svelte";
  import { cn } from "./cn";

  /** Ported from @decocms/ui `Combobox`. Controlled: `value` changes only through `onChange`. The render props are snippets, and `width` is a complete class literal. */
  const props: {
    options: ComboboxOption[];
    value: string;
    onChange: (value: string) => void;
    renderItem?: Snippet<[ComboboxOption, boolean]>;
    emptyMessage?: string;
    searchPlaceholder?: string;
    /** Override how the search matches. Omitted keeps the fuzzy default, which scores subsequences: noisy once there are dozens of similarly-worded options. */
    filter?: (value: string, search: string, keywords?: string[]) => number;
    /** Trailing control on the search row. Receives a close, since whatever it opens replaces this popover. */
    renderSearchAction?: Snippet<[() => void]>;
    /** The search text as typed, for options fetched by query. Reset to "" on close. */
    onSearchChange?: (search: string) => void;
    placeholder?: string;
    triggerClassName?: string;
    width?: string;
    renderTrigger?: Snippet<[ComboboxOption | undefined]>;
    /** The trigger's accessible name, for a combobox without a visible label. */
    ariaLabel?: string;
    contentClassName?: string;
  } = $props();

  const selectedOption = $derived(optionOf(props.options, props.value));
  let open = $state(false);

  const resetSearch = (next: boolean) => {
    if (!next) props.onSearchChange?.("");
  };
  function close() {
    open = false;
    props.onSearchChange?.("");
  }
</script>

<Popover bind:open onOpenChange={resetSearch}>
  <PopoverTrigger>
    {#snippet child({ props: attributes })}
      <ComboboxTrigger
        {attributes}
        option={selectedOption}
        placeholder={props.placeholder}
        triggerClassName={props.triggerClassName}
        width={props.width}
        renderTrigger={props.renderTrigger}
        ariaLabel={props.ariaLabel}
      />
    {/snippet}
  </PopoverTrigger>
  <!-- The width comes last because React set it inline, above any class. -->
  <PopoverContent
    class={cn("p-0", props.contentClassName, "w-(--bits-popover-anchor-width)")}
  >
    <ComboboxList
      options={props.options}
      value={props.value}
      onChange={props.onChange}
      renderItem={props.renderItem}
      emptyMessage={props.emptyMessage}
      searchPlaceholder={props.searchPlaceholder}
      filter={props.filter}
      renderSearchAction={props.renderSearchAction}
      onSearchChange={props.onSearchChange}
      onclose={close}
    />
  </PopoverContent>
</Popover>
