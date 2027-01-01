<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import Button from "./Button.svelte";
  import DropdownMenu from "./DropdownMenu.svelte";
  import DropdownMenuContent from "./DropdownMenuContent.svelte";
  import DropdownMenuTrigger from "./DropdownMenuTrigger.svelte";
  import {
    filterUser,
    usersById,
    type Filter,
    type FilterBarUser,
  } from "./filter-bar";
  import FilterBarLabel from "./FilterBarLabel.svelte";
  import FilterBarSteps from "./FilterBarSteps.svelte";
  import { FilterDraft } from "./filterDraft.svelte";
  import Icon from "./Icon.svelte";

  /** Ported from @decocms/ui `FilterBar`. Controlled: `filters` changes only through `onFiltersChange`. The render props are snippets. */
  let {
    filters,
    onFiltersChange,
    availableUsers = [],
    renderUserItem,
    renderUserFilter,
  }: {
    filters: Filter[];
    onFiltersChange: (filters: Filter[]) => void;
    availableUsers?: FilterBarUser[];
    renderUserItem?: Snippet<[FilterBarUser]>;
    renderUserFilter?: Snippet<
      [{ users: FilterBarUser[]; onSelect: (userId: string) => void }]
    >;
  } = $props();

  const draft = new FilterDraft();
  const users = $derived(usersById(availableUsers));
  function apply(value: string) {
    onFiltersChange(draft.put(filters, value));
    draft.reset();
  }
  const edit = (filter: Filter) => () => draft.edit(filter);
  const remove = (filter: Filter) => (event: MouseEvent) => {
    event.stopPropagation();
    onFiltersChange(filters.filter((f) => f.id !== filter.id));
  };

  let contentRef = $state.raw<HTMLElement | null>(null);

  /** Radix keeps focus in the open menu: on the panel, or on the field that asks for it. Bits UI would pick the back arrow on open and drop focus when a step replaces the focused row. */
  function restoreFocus() {
    if (!draft.open || !contentRef) return;
    if (contentRef.contains(document.activeElement)) return;
    const target =
      contentRef.querySelector<HTMLElement>("[autofocus]") ?? contentRef;
    target.focus({ preventScroll: true });
  }
  function focusPanel(event: Event) {
    event.preventDefault();
    requestAnimationFrame(restoreFocus);
  }
  $effect(() => {
    void draft.column;
    void draft.operator;
    void tick().then(restoreFocus);
  });
</script>

{#snippet menu()}
  <!-- Radix removes the focused panel's outline itself. -->
  <DropdownMenuContent
    bind:ref={contentRef}
    align="start"
    class="w-64 outline-none"
    onOpenAutoFocus={focusPanel}
  >
    <FilterBarSteps
      {draft}
      onapply={apply}
      users={availableUsers}
      {renderUserItem}
      {renderUserFilter}
    />
  </DropdownMenuContent>
{/snippet}

<div class="flex items-center gap-2 flex-wrap">
  {#each filters as filter (filter.id)}
    <DropdownMenu
      bind:open={
        () => draft.at(filter.id),
        (open) => {
          if (!open) draft.leave(filter.id);
        }
      }
    >
      <DropdownMenuTrigger>
        {#snippet child({ props })}
          <div
            {...props}
            class="group flex items-center gap-1 px-3 h-8 bg-accent rounded-lg text-sm cursor-pointer hover:bg-secondary-hover transition-colors"
            onclick={edit(filter)}
          >
            <FilterBarLabel
              {filter}
              user={filterUser(filter, users)}
              {renderUserItem}
            />
            <button
              type="button"
              onclick={remove(filter)}
              class="flex items-center justify-center w-0 opacity-0 group-hover:w-4 group-hover:opacity-100 text-muted-foreground hover:text-foreground transition-all overflow-hidden cursor-pointer disabled:cursor-not-allowed"
            >
              <Icon icon="x" size={16} />
            </button>
          </div>
        {/snippet}
      </DropdownMenuTrigger>
      {#if draft.at(filter.id)}
        {@render menu()}
      {/if}
    </DropdownMenu>
  {/each}

  <DropdownMenu
    bind:open={
      () => draft.at(null),
      (open) => {
        if (open) draft.open = true;
        else draft.reset();
      }
    }
  >
    <DropdownMenuTrigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="sm"
          class="h-8 text-muted-foreground hover:text-foreground"
        >
          <Icon icon="plus" size={16} />
          Add filter
        </Button>
      {/snippet}
    </DropdownMenuTrigger>
    {@render menu()}
  </DropdownMenu>
</div>
