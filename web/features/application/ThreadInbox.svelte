<script lang="ts">
  // The Inbox's list (Gimenes, Inbox v3): one row per thread that is for you, across your rooms, in the DM list's row
  // (InboxRow) and with the room's own thread row (ThreadRow, as InboxList): the thread's opener with the room's tile in the corner, the title and
  // the time, then "room · Name: preview" and the red number. Open threads only (Gimenes: no done section), in one
  // list, newest first (msg 4594), through the pill's filter (`filter`, list-pills): the threads where you wrote, were mentioned or your agent spoke; one that
  // asks something of you (threadAsk.ts inboxAsk) carries its reason, request, priority and next action on its row. An agent's line names whose agent it
  // is ("Claude de Ana: … você …": that "você" is Ana). The next page loads when the list's foot comes into view
  // (`onmore`). A click opens its thread as every open does: at what you last read, else the end
  // (threadInbox.ts inboxTarget); a right-click, a long press or Shift+F10 opens the room's thread menu (`onmenu`).
  import ThreadInboxSkeleton from "./ThreadInboxSkeleton.svelte";
  import InboxRowMenu from "./threads/InboxRowMenu.svelte";
  import { LeavingRows } from "./threads/leaving.svelte";
  import { InboxLines } from "./threads/lines.svelte";
  import { Paging } from "./threads/paging.svelte";
  import { RowMenu } from "./threads/rowMenu.svelte";
  import ThreadFoot from "./threads/ThreadFoot.svelte";
  import ThreadRows from "./threads/ThreadRows.svelte";
  import type { ThreadInboxProps } from "./threads/types";
  const props: ThreadInboxProps = $props();
  const filter = () => props.filter ?? "all";
  const leaving = new LeavingRows(
    () => props.rows,
    () => !!props.loading,
  );
  const lines = new InboxLines(() => ({
    threads: leaving.shown,
    conversations: props.conversations ?? [],
    filter: filter(),
    selected: props.selected ?? null,
    holding: props.holding ?? false,
  }));
  const foot = new Paging(() => ({
    filter: filter(),
    count: lines.all.length,
    more: props.more ?? false,
    paging: props.paging ?? false,
    failed: props.failed ?? false,
    holding: props.holding ?? false,
    onmore: props.onmore,
  }));
  const menuState = $derived(props.menuOwner?.state.current);
  const menu = new RowMenu(() => ({
    owner: props.menuOwner,
    binding: menuState?.binding ?? null,
    draft: (key) => props.drafts?.get(key),
  }));
</script>

{#if props.loading}<ThreadInboxSkeleton
    label={props.t("Carregando…")}
  />{:else if lines.all.length}<ThreadRows
    list={props}
    {lines}
    {leaving}
    {menu}
  />{:else if !foot.speaks}<p
    data-thread-inbox-empty
    role="status"
    class="m-0 px-4 py-10 text-center text-sm text-muted-foreground"
  >
    {props.empty}
  </p>{/if}
{#if !props.loading && foot.shown}<ThreadFoot
    t={props.t}
    {foot}
    count={lines.all.length}
    onretry={props.onretry}
  />{/if}

{#if props.menuOwner}<InboxRowMenu
    {menu}
    owner={props.menuOwner}
    t={props.t}
    onstatus={props.onstatus}
  />{/if}
