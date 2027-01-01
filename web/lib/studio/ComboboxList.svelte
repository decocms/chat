<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ComboboxOption } from "./combobox";
  import Command from "./Command.svelte";
  import CommandEmpty from "./CommandEmpty.svelte";
  import CommandGroup from "./CommandGroup.svelte";
  import CommandInput from "./CommandInput.svelte";
  import CommandItem from "./CommandItem.svelte";
  import CommandList from "./CommandList.svelte";
  import Icon from "./Icon.svelte";
  import { cn } from "./cn";

  /** The search and the options of an open Combobox. Picking the chosen option again clears it. */
  const props: {
    options: ComboboxOption[];
    value: string;
    onChange: (value: string) => void;
    renderItem?: Snippet<[ComboboxOption, boolean]>;
    emptyMessage?: string;
    searchPlaceholder?: string;
    filter?: (value: string, search: string, keywords?: string[]) => number;
    renderSearchAction?: Snippet<[() => void]>;
    onSearchChange?: (search: string) => void;
    onclose: () => void;
  } = $props();

  const pick = (option: ComboboxOption) => () => {
    props.onChange(option.value === props.value ? "" : option.value);
    props.onclose();
  };
</script>

{#snippet searchAction()}
  {@render props.renderSearchAction?.(props.onclose)}
{/snippet}

<Command filter={props.filter}>
  <CommandInput
    placeholder={props.searchPlaceholder ?? "Search..."}
    class="h-9"
    onValueChange={props.onSearchChange}
    action={props.renderSearchAction ? searchAction : undefined}
  />
  <CommandList>
    <CommandEmpty>{props.emptyMessage ?? "No results found."}</CommandEmpty>
    <CommandGroup>
      {#each props.options as option (option.value)}
        {@const isSelected = props.value === option.value}
        <CommandItem value={option.label} onSelect={pick(option)}>
          {#if props.renderItem}
            {@render props.renderItem(option, isSelected)}
          {:else}
            {option.label}
            <Icon
              icon="check"
              class={cn("ml-auto", isSelected ? "opacity-100" : "opacity-0")}
            />
          {/if}
        </CommandItem>
      {/each}
    </CommandGroup>
  </CommandList>
</Command>
