<script lang="ts">
  import Command from "./Command.svelte";
  import CommandEmpty from "./CommandEmpty.svelte";
  import CommandGroup from "./CommandGroup.svelte";
  import CommandInput from "./CommandInput.svelte";
  import CommandList from "./CommandList.svelte";
  import { toggled, type Option } from "./multi-select";
  import MultiSelectRow from "./MultiSelectRow.svelte";

  /** The search and the rows of an open MultiSelect. */
  let {
    options,
    selected,
    onchange,
    onenter,
    onSearchChange,
  }: {
    options: Option[];
    selected: string[];
    onchange: (value: string[]) => void;
    /** Enter in the search. */
    onenter: () => void;
    onSearchChange?: (term: string) => void;
  } = $props();

  const all = () => selected.length === options.length;
  const toggleAll = () =>
    onchange(all() ? [] : options.map((option) => option.value));
  const toggle = (option: Option) => () =>
    onchange(toggled(selected, option.value));
  function editSelection(
    event: KeyboardEvent & { currentTarget: HTMLInputElement },
  ) {
    if (event.key === "Enter") {
      onenter();
    } else if (event.key === "Backspace" && !event.currentTarget.value) {
      onchange(selected.slice(0, -1));
    }
  }
</script>

<Command shouldFilter={!onSearchChange} class="rounded-xl">
  <CommandInput
    placeholder="Search..."
    onkeydown={editSelection}
    onValueChange={onSearchChange}
    class="rounded-t-xl"
  />
  <CommandList class="rounded-b-xl">
    <CommandEmpty>No results found.</CommandEmpty>
    <CommandGroup>
      <MultiSelectRow
        label="(Select All)"
        checked={all() && options.length > 0}
        ontoggle={toggleAll}
      />
      {#each options as option (option.value)}
        <MultiSelectRow
          label={option.label}
          icon={option.icon}
          checked={selected.includes(option.value)}
          ontoggle={toggle(option)}
        />
      {/each}
    </CommandGroup>
  </CommandList>
</Command>
