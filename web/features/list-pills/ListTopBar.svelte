<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import RoomSearchField from "../chat/RoomSearchField.svelte";
  import { NO_SEARCH, type SearchFilter } from "../chat/roomSearch";
  import { cn } from "../../lib/studio/utils";
  import { placeLook, type PlaceTint } from "../app-navigation/tints";
  /**
   * A list's top bar, version B (Gimenes, deco.chat df22340d msgs 4726, 4745): the search, always open and the bar's
   * whole width ("Buscar", with its "/" key), then the + (`action`): the Inbox's + menu, or a room's Nova thread. The
   * search is the room's search field (RoomSearchField, with its person filter): words in it put the results in the
   * list's place (the caller's `value`); Esc or its × clears it. "/" anywhere but a field focuses it.
   * With `place` (a computer: the Inbox or a room), the bar's row names where the list is, in its color (Gui, sidebar
   * "C · topo"): its icon, its name and the +; the search goes under it.
   */
  let {
    value = $bindable(NO_SEARCH),
    label,
    members,
    me,
    vb,
    action,
    place,
    class: className,
  }: {
    value: SearchFilter;
    /** What it searches, for a screen reader ("Buscar no Inbox", "Buscar na sala"). */
    label: string;
    members: readonly string[];
    me: string;
    vb: ComponentProps<typeof RoomSearchField>["vb"];
    action?: Snippet<[boolean?]>;
    /** Where the list is: the Inbox or a room, its name, its color and its icon (36 px). */
    place?: { title: string; tint: PlaceTint; icon: Snippet };
    class?: string;
  } = $props();
  const look = $derived(place ? placeLook(place.tint) : null);
  let field = $state<HTMLInputElement | null>(null);
  function slash(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.key !== "/" ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      !field?.isConnected ||
      !field.offsetParent ||
      // A loading screen's copy of the bar (RoomSkeleton) is inert: "/" is not for it.
      !!field.closest("[inert]")
    )
      return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        "input, textarea, select, [contenteditable=true], [contenteditable=''], [role=dialog]",
      )
    )
      return;
    event.preventDefault();
    field.focus();
  }
</script>

<svelte:window onkeydown={slash} />

{#snippet searchField()}<RoomSearchField
    {value}
    onchange={(next) => (value = next)}
    {members}
    {me}
    {vb}
    {label}
    bind:field
    placeholder={vb.t("Buscar")}
    hint="/"
    class="h-8 min-w-0 flex-1 px-2 [&_input]:min-w-12 [&_[data-search-person]]:min-w-11 [&_[data-search-person]]:shrink"
  />{/snippet}
{#snippet newButton()}{#if action}<span
      data-list-new
      class="flex shrink-0 [&_button]:size-8 [&_button]:rounded-lg [&_button]:text-muted-foreground [&_button]:hover:bg-sidebar-accent [&_button]:hover:text-foreground [&_svg]:size-4"
      >{@render action()}</span
    >{/if}{/snippet}
{#if place && look}<SidebarHeader
    class={cn("gap-2.5 md:px-3", className, look.wash, look.line)}
  >
    <div
      data-place-header
      data-place-tint={place.tint ?? undefined}
      class="flex min-w-0 flex-1 items-center gap-2.5"
    >
      <span class="relative flex size-9 shrink-0 items-center justify-center"
        >{@render place.icon()}</span
      ><span
        data-place-name
        class="min-w-0 flex-1 truncate text-base font-semibold text-sidebar-foreground"
        >{place.title}</span
      >{@render newButton()}
    </div>
  </SidebarHeader>
  <div
    data-list-top-bar
    class={cn("flex min-w-0 items-center pt-2 md:-mx-2 md:px-3", className)}
  >
    {@render searchField()}
  </div>{:else}<SidebarHeader class={cn("gap-1.5 md:px-3", className)}>
    <div data-list-top-bar class="flex min-w-0 flex-1 items-center gap-1.5">
      {@render searchField()}{@render newButton()}
    </div>
  </SidebarHeader>{/if}
