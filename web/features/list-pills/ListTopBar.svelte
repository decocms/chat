<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import RoomSearchField from "../chat/RoomSearchField.svelte";
  import { NO_SEARCH, type SearchFilter } from "../chat/roomSearch";
  import { cn } from "../../lib/studio/cn";
  /**
   * A list's top bar, version B (Gimenes, deco.chat df22340d msgs 4726, 4745): the search, always open and the bar's
   * whole width ("Buscar", with its "/" key), then the + (`action`): the Inbox's + menu, or a room's Nova thread. The
   * search is the room's search field (RoomSearchField, with its person filter): words in it put the results in the
   * list's place (the caller's `value`); Esc or its × clears it. "/" anywhere but a field focuses it.
   */
  let {
    value = $bindable(NO_SEARCH),
    label,
    members,
    me,
    vb,
    action,
    class: className,
  }: {
    value: SearchFilter;
    /** What it searches, for a screen reader ("Buscar no Inbox", "Buscar na sala"). */
    label: string;
    members: readonly string[];
    me: string;
    vb: ComponentProps<typeof RoomSearchField>["vb"];
    action?: Snippet<[boolean?]>;
    class?: string;
  } = $props();
  let field = $state.raw<HTMLInputElement | null>(null);
  const search = (next: SearchFilter) => {
    value = next;
  };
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

<!-- In the threads box (thread a2bc8406): the box's own 8 px, no hairline under it. -->
<SidebarHeader class={cn("gap-1.5 md:mt-0 md:h-8 md:border-b-0", className)}>
  <div data-list-top-bar class="flex min-w-0 flex-1 items-center gap-1.5">
    <RoomSearchField
      {value}
      onchange={search}
      {members}
      {me}
      {vb}
      {label}
      bind:field
      placeholder={vb.t("Buscar")}
      hint="/"
      class="h-8 min-w-0 flex-1 px-2 [&_input]:min-w-12 [&_[data-search-person]]:min-w-11 [&_[data-search-person]]:shrink"
    />{#if action}<span
        data-list-new
        class="flex shrink-0 [&_button]:size-8 [&_button]:rounded-lg [&_button]:text-muted-foreground [&_button]:hover:bg-sidebar-accent [&_button]:hover:text-foreground [&_svg]:size-4"
        >{@render action()}</span
      >{/if}
  </div>
</SidebarHeader>
