<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "./Button.svelte";
  import DropdownMenuItem from "./DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "./DropdownMenuSeparator.svelte";
  import {
    COLUMNS,
    DATE_PRESETS,
    isTextColumn,
    isUserColumn,
    stepTitle,
    TEXT_OPERATOR_ENTRIES,
    type FilterBarUser,
    type FilterColumn,
    type FilterOperator,
  } from "./filter-bar";
  import FilterBarText from "./FilterBarText.svelte";
  import FilterBarUsers from "./FilterBarUsers.svelte";
  import type { FilterDraft } from "./filterDraft.svelte";
  import Icon from "./Icon.svelte";

  /** What the menu of a FilterBar shows: the columns, then the operators of the column, then its values. */
  let {
    draft,
    onapply,
    users,
    renderUserItem,
    renderUserFilter,
  }: {
    draft: FilterDraft;
    /** The value is chosen: the filter is done. */
    onapply: (value: string) => void;
    users: FilterBarUser[];
    renderUserItem?: Snippet<[FilterBarUser]>;
    renderUserFilter?: Snippet<
      [{ users: FilterBarUser[]; onSelect: (userId: string) => void }]
    >;
  } = $props();

  const pickColumn = (column: FilterColumn) => () => draft.pickColumn(column);
  const pickOperator = (operator: FilterOperator) => () =>
    draft.pickOperator(operator);
  const apply = (value: string) => () => onapply(value);
  const back = () => draft.back();
</script>

{#snippet row(label: string, onSelect: () => void)}
  <DropdownMenuItem closeOnSelect={false} {onSelect}>
    {label}
  </DropdownMenuItem>
{/snippet}

{#if !draft.column}
  <div class="px-2 py-1.5">
    <p class="text-xs text-pretty text-muted-foreground uppercase font-mono">
      Select to filter
    </p>
  </div>
  {#each COLUMNS as [column, label] (column)}
    {@render row(label, pickColumn(column))}
  {/each}
{:else if isUserColumn(draft.column) && users.length === 0 && !renderUserFilter}
  <div class="px-2 py-3 text-sm text-muted-foreground">
    No users available for filtering.
  </div>
{:else}
  <!-- One header for the operator and value steps, so the back arrow keeps focus between them. -->
  <div class="px-2 py-1.5 flex items-center gap-2">
    <Button variant="ghost" size="icon" class="h-6 w-6" onclick={back}>
      <Icon icon="arrow-left" size={16} />
    </Button>
    <p class="text-xs text-pretty text-muted-foreground uppercase font-mono">
      {stepTitle(draft.column, draft.operator)}
    </p>
  </div>
  <DropdownMenuSeparator />
  {#if !draft.operator}
    {#each TEXT_OPERATOR_ENTRIES as [operator, label] (operator)}
      {@render row(label, pickOperator(operator))}
    {/each}
  {:else if isTextColumn(draft.column)}
    <FilterBarText bind:value={draft.value} {onapply} />
  {:else if !isUserColumn(draft.column)}
    {#each DATE_PRESETS as preset (preset.value)}
      {@render row(preset.label, apply(preset.value))}
    {/each}
  {:else if renderUserFilter}
    {@render renderUserFilter({ users, onSelect: onapply })}
  {:else}
    <FilterBarUsers {users} {renderUserItem} onpick={onapply} />
  {/if}
{/if}
