<script lang="ts">
  import type { Snippet } from "svelte";
  import Command from "./Command.svelte";
  import CommandEmpty from "./CommandEmpty.svelte";
  import CommandGroup from "./CommandGroup.svelte";
  import CommandInput from "./CommandInput.svelte";
  import CommandItem from "./CommandItem.svelte";
  import CommandList from "./CommandList.svelte";
  import type { FilterBarUser } from "./filter-bar";

  /** The people to pick from in a FilterBar, with a search. */
  let {
    users,
    renderUserItem,
    onpick,
  }: {
    users: FilterBarUser[];
    renderUserItem?: Snippet<[FilterBarUser]>;
    onpick: (userId: string) => void;
  } = $props();
  const pick = (user: FilterBarUser) => () => onpick(user.id);
</script>

<Command class="border-0">
  <CommandInput placeholder="Search users..." class="h-9" />
  <CommandList>
    <CommandEmpty>No users found.</CommandEmpty>
    <CommandGroup>
      {#each users as user (user.id)}
        <CommandItem onSelect={pick(user)}>
          {#if renderUserItem}
            {@render renderUserItem(user)}
          {:else}
            <span class="truncate">{user.name ?? user.id}</span>
          {/if}
        </CommandItem>
      {/each}
    </CommandGroup>
  </CommandList>
</Command>
