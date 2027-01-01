<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    COLUMN_LABELS,
    filterLabel,
    type Filter,
    type FilterBarUser,
  } from "./filter-bar";

  /** What a filter of a FilterBar says: the column and the person, or the column, the operator and the value. */
  let {
    filter,
    user,
    renderUserItem,
  }: {
    filter: Filter;
    /** The person that the filter names. */
    user: FilterBarUser | undefined;
    renderUserItem?: Snippet<[FilterBarUser]>;
  } = $props();
</script>

{#if user}
  <div class="flex items-center gap-2">
    <!-- The colon is its own text node, as in React: one node measures 1/64px narrower. -->
    <span class="text-muted-foreground"
      >{COLUMN_LABELS[filter.column]}{#if true}:{/if}</span
    >
    {#if renderUserItem}
      {@render renderUserItem(user)}
    {:else}
      <span class="text-foreground">
        {user.name ?? user.id}
      </span>
    {/if}
  </div>
{:else}
  <span class="text-foreground">{filterLabel(filter)}</span>
{/if}
