<script lang="ts">
  import type { SidebarProps } from "../../app/sidebar";
  import DmNav from "../app-navigation/DmNav.svelte";
  import { isGroupBook } from "../room-scope/groupBook";
  import MutationStatus from "./MutationStatus.svelte";
  import { panelClass } from "./panel/drawn";
  import Foot from "./panel/Foot.svelte";
  import { createSidebarPanel } from "./panel/panel.svelte";
  import RowMenu from "./panel/RowMenu.svelte";
  import ThreadDialogs from "./panel/ThreadDialogs.svelte";
  import Threads from "./panel/Threads.svelte";
  /** A room's sidebar: its threads, or your DM list. */
  const props: SidebarProps = $props();
  // A DM (src/dm.ts), or a group conversation (book.group, from /api/me): its sidebar is your DM list; it is only a
  // conversation (no threads, views or epics in the list).
  const isDm = () => !!props.room.book.dm || isGroupBook(props.room.book);
  const panel = createSidebarPanel(() => props, {
    unsent: () => void props.drafts?.unsentChanges.current,
    sending: () => void props.drafts?.sendingChanges.current,
  });
</script>

<section data-room-sidebar-panel class={panelClass(isDm())}>
  <!-- No This room | All rooms tabs: the phone's Home lists every room (Gimenes #4071). -->
  {#if isDm()}<!-- A DM is only a conversation: its row, no threads, views or epics under it. -->
    <DmNav
      controller={props.appNavigation.controller}
      lang={props.appNavigation.lang}
    />{:else}<!-- Its full height, like Pinned and People below: the sidebar scrolls whole (one scroll, never two). -->
    <div
      class="flex shrink-0 flex-col gap-3 max-md:min-h-0 max-md:shrink md:min-h-0 md:flex-1 md:shrink"
    >
      <Threads at={props} {panel} />
    </div>{/if}
  <MutationStatus owner={panel.owner} t={props.vb.t} />
  {#key panel.menu}{#if panel.menu && panel.menuEpic}<RowMenu
        menu={panel.menu}
        epic={panel.menuEpic}
        at={props}
        {panel}
      />{/if}{/key}
  <ThreadDialogs at={props} {panel} />
  <p role="status" aria-live="polite" class="sr-only">{panel.announcement}</p>
  <Foot at={props} />
</section>
