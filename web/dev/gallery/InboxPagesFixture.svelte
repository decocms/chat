<script lang="ts">
  import InboxNavList from "../../features/application/ThreadInbox.svelte";
  import InboxList from "../../features/room-sidebar/InboxList.svelte";
  import { inboxFoot } from "../../features/application/inbox";
  import type { ListFilter } from "../../features/list-pills/model";
  import { noop } from "./fixture";
  import { forYou, inboxPages, ME } from "./inboxPages";
  // The Inbox's pages under a pill: the real owner (createApplicationInbox) and the real lists over a slow, fake
  // server. `dev/gallery.html?probe=inbox-pages&unread=25`: 35 threads, unread at those places (`unread=all`: each one).
  // `total=`, `delay=` ms, `fail=2`: the second read fails once, `fail=pages`: each next page fails, `filter=all|unread`, `list=room`: a room's Pra você.
  // `pins=N` (with `list=room`): N pinned items (0: none), drawn as the room's `pinned` snippet (a stand-in for PinnedItems,
  // with its add row: a press marks the list `data-pin-added`).
  // The button "Novidade" (`data-inbox-pages-wait`): something waits on you in thread 5, so the list reads again.
  // The room layout browser suite uses it.
  const params = new URL(location.href).searchParams;
  const inRoom = params.get("list") === "room";
  const filter = (params.get("filter") ?? "unread") as ListFilter;
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const { owner, reads, flying, pins, rowsOf, room, vb, wait } =
    inboxPages(params);
  const view = owner.state;
  owner.open();
  $effect(() => () => owner.dispose());
  const inbox = $derived($view);
  const foot = $derived(inboxFoot(owner, inbox));
  let pinAdded = $state(false);
  const addPin = () => {
    pinAdded = true;
  };
  const none = () => null;
</script>

<main
  data-inbox-pages-probe
  data-reads={reads.current}
  data-flying={flying.current}
  class="flex h-dvh flex-col bg-sidebar font-sans text-sidebar-foreground max-md:bg-background"
>
  <button type="button" data-inbox-pages-wait class="sr-only" onclick={wait}
    >Novidade</button
  >
  <div
    class="min-h-0 w-full flex-1 overflow-y-auto md:w-72"
    data-pin-added={pinAdded || undefined}
  >
    {#snippet pinned()}<ul data-pins class="m-0 list-none p-0">
        {#each pins as label (label)}<li
            data-pin-id={label}
            class="px-3 py-2.5"
          >
            {label}
          </li>{/each}
      </ul>
      <button type="button" data-pin-add onclick={addPin}>Fixar um link</button
      >{/snippet}
    {#if inRoom}<InboxList
        {room}
        pinned={params.has("pins") ? pinned : undefined}
        thread=""
        {vb}
        lang="pt"
        onopen={noop}
        scopedForYou={forYou(inbox, foot)}
      />{:else}<InboxNavList
        rows={rowsOf(inbox.threads)}
        me={ME}
        {filter}
        loading={!inbox.loaded && !inbox.error}
        holding={inbox.phase === "loading"}
        t={vb.t}
        ago={vb.ago}
        name={vb.name}
        avatarVersion={none}
        onopen={noop}
        roomIcon={none}
        lang="pt"
        {...foot}
        empty="Nada novo agora."
      />{/if}
  </div>
</main>
