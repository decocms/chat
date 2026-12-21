<script lang="ts" module>
  // Opening a DM draws a new list (the room is rebuilt): the row you clicked
  // stays where it was on screen, so the list doesn't jump under the pointer.
  let anchor: { id: string; top: number } | null = null;
  const link = (row: Element | null | undefined) =>
    row?.querySelector<HTMLElement>(":scope > a") ?? null;
  function keepRow(node: HTMLElement) {
    const remember = (event: MouseEvent) => {
      const row =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("li[data-dm]")
          : null;
      const rowLink = link(row);
      anchor =
        row && rowLink
          ? {
              id: row.dataset.dm ?? "",
              top: rowLink.getBoundingClientRect().top,
            }
          : null;
    };
    node.addEventListener("click", remember, true);
    const selected = anchor
      ? link(node.querySelector(`li[data-dm="${anchor.id}"]`))
      : null;
    if (anchor && selected?.hasAttribute("aria-current")) {
      let box = selected.parentElement;
      while (box && box.scrollHeight <= box.clientHeight)
        box = box.parentElement;
      if (box)
        box.scrollTop += selected.getBoundingClientRect().top - anchor.top;
    }
    return { destroy: () => node.removeEventListener("click", remember, true) };
  }
</script>

<script lang="ts">
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import {
    conversationEntries,
    dmEntries,
    type DmEntry,
    type GroupEntry,
  } from "../home/model";
  import type { AppNavigationSession } from "./controller";
  import NewMessage from "./NewMessage.svelte";
  import { openBroadcastComposer } from "../broadcasts/composer";
  import ConversationRow from "./ConversationRow.svelte";
  import Requests from "./Requests.svelte";
  import HomeRow from "./HomeRow.svelte";
  import InboxRow from "./InboxRow.svelte";
  import RoomRow from "./RoomRow.svelte";
  import FavoriteRooms from "./FavoriteRooms.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { roomMenuTrigger } from "./roomMenuTrigger";
  import { badge, roomRows } from "../../../shared/state/select";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import { createFlipList } from "../../lib/components/flipList";
  import { untrack } from "svelte";
  import { arrangeList, conversationFacts } from "../list-order/model";
  import { listOrder } from "../list-order/store";
  import { showEmpty } from "../list-order/copy";
  import { createApplicationCopy } from "../application/copy";
  /**
   * Your home's own sidebar, built like a room's: "Mensagens diretas" names
   * it in the header row, with a `+` to start a conversation. Then small rows
   * where a room has its Main thread and Inbox: Home, your Inbox (all rooms,
   * at `/?inbox`) and "Você" (you and your Claude). Then "Pedidos" (invites and message requests waiting for your
   * yes) and the conversations you've had (src/dm.ts), then "Arquivadas" when
   * you archived one (it opens the Archive). A DM is only a
   * conversation: its row opens it, with nothing nested under it. The rail's
   * search (⌘K) finds a person or a conversation.
   */
  let {
    controller,
    lang,
    header = true,
    flat = false,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    /** Its own header ("Mensagens diretas" and +). The smart Inbox's sidebar draws one header over
     *  its two lists (SmartSidebar: Conversas | DMs, and the +), so this list has none there. */
    header?: boolean;
    /** The smart Inbox's DMs tab, with "Você" in the list and no "Conversas" header. */
    flat?: boolean;
  } = $props();
  const personal = $derived(controller.personal.state),
    facts = $derived(controller.personal.facts),
    nav = $derived(controller.state),
    company = $derived(controller.company);
  const dms = $derived(dmEntries($personal.me));
  const current = $derived($nav.roomId ?? null);
  // The DMs and groups as every list has them (the state module's `roomRows`: which ones, their order, bold). Here
  // "Você" is its own row on top (it opens before anything was written there), but in the Inbox's DMs tab (`flat`).
  // The Inbox's DMs tab (`flat`) follows its ⇅ menu (list-order, in SmartSidebar's bar): Mostrar and Ordenar, yours.
  // The open conversation is never left out. The other DM list has no menu: newest first, as before.
  const me = $derived($personal.me?.email ?? "");
  const menuOrder = $derived(listOrder(me, "dms"));
  const t = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  const conversations = $derived.by(() => {
    const entries = conversationEntries($personal.me);
    const rows = roomRows($facts, "dms", current);
    return (
      flat
        ? arrangeList(
            rows,
            $menuOrder,
            (row) => conversationFacts(row, me),
            (row) => row.room.id === current,
          )
        : rows
    ).flatMap((row) => {
      const item = entries.get(row.room.id);
      return item && (flat || !("dm" in item && item.dm.self))
        ? [{ item, id: row.room.id }]
        : [];
    });
  });
  let list = $state<HTMLElement | null>(null);
  const order = $derived(conversations.map((row) => row.id).join());
  const flip = createFlipList(() =>
    list ? list.querySelectorAll<HTMLElement>(":scope > li[data-dm]") : [],
  );
  $effect.pre(() => {
    void order;
    untrack(flip.measure);
  });
  $effect(() => {
    void order;
    untrack(flip.play);
  });
  const archivedDms = $derived($personal.me?.archived_dms ?? 0);
</script>

{#snippet dm(entry: DmEntry)}
  {@const online = entry.self || $personal.online[entry.email] === true}
  <li
    data-dm={entry.room.id}
    data-presence={online ? "online" : "offline"}
    class="-mx-2 max-md:-mx-4"
    use:roomMenuTrigger={(trigger, point) =>
      controller.openMenu(entry.room.id, trigger, point)}
  >
    <ConversationRow
      conversation={{ dm: entry }}
      me={$personal.me}
      facts={$facts}
      online={$personal.online}
      now={$personal.now}
      selected={current === entry.room.id}
      {lang}
      onopen={() => controller.callbacks.navigate({ roomId: entry.room.id })}
    />
  </li>{/snippet}

{#snippet group(entry: GroupEntry)}
  <!-- A group conversation (src/rooms.ts openGroup): an ordinary room, listed here with the DMs. No presence dot:
       presence is a DM's (src/presence.ts). -->
  <li
    data-dm={entry.room.id}
    data-group={entry.room.id}
    class="-mx-2 max-md:-mx-4"
    use:roomMenuTrigger={(trigger, point) =>
      controller.openMenu(entry.room.id, trigger, point)}
  >
    <ConversationRow
      conversation={{ group: entry }}
      me={$personal.me}
      facts={$facts}
      online={$personal.online}
      now={$personal.now}
      selected={current === entry.room.id}
      {lang}
      onopen={() => controller.callbacks.navigate({ roomId: entry.room.id })}
    />
  </li>{/snippet}

<nav
  aria-label={homeText(lang, "dms")}
  data-dm-nav
  use:keepRow
  class={[
    // Its own type: the home's aside inherits the shell's leading-6 (24px), a DM's room sidebar leading-5 (20px).
    // Inherited, every row was 4px taller at home, so Inbox ↔ Você moved the list (Gimenes).
    "flex min-h-0 flex-col gap-3 font-sans text-sm leading-5",
    // Desktop: the list scrolls itself, between the header and the user center, which stays pinned (Gimenes).
    "md:flex-1",
  ]}
>
  {#if header}
    <!-- The sidebar's name, like a room's, with a new message (+) at its end. -->
    <SidebarHeader class="md:pr-2 md:pl-4"
      ><h2 class="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
        {homeText(lang, "dms")}
      </h2>
      {#if $personal.me}<NewMessage
          me={$personal.me}
          {lang}
          onconnect={controller.callbacks.connect}
          ondismiss={controller.callbacks.dismiss}
          ongroup={controller.callbacks.group}
          onbroadcast={openBroadcastComposer}
        />{/if}</SidebarHeader
    >{/if}
  <!-- Favoritos only with the Inbox open (Pedro, #831): not in a room, a DM or Você. -->
  <!-- Not in the Inbox's DMs tab (`flat`): only the conversations, as the desktop app's dm_tab (Pamela, over #831 for this tab). -->
  {#if !current && !flat}<FavoriteRooms {controller} {lang} />{/if}
  <!-- The DM rows go edge to edge (their own padding inside): the list reaches the sidebar's
       edges and the other rows keep their inset. -->
  <ul
    bind:this={list}
    class={[
      "m-0 flex min-h-0 list-none flex-col overflow-y-auto",
      "-mx-2 px-2 max-md:-mx-4 max-md:px-4 md:flex-1 md:overscroll-contain",
    ]}
  >
    <!-- A computer has no Inbox row: the rail's cube is the smart Inbox, and the sidebar's Conversas tab lists the
         threads (SmartSidebar). -->
    <!-- Phone: Home, Inbox and You, where a room has its Main thread and Inbox. -->
    <li class="md:hidden">
      <!-- With an Inbox row under it, the count is on the Inbox (like a room's), not on Home. -->
      <HomeRow
        selected={!current && !$nav.inbox}
        waiting={controller.callbacks.inbox ? 0 : badge($facts, "threads")}
        {lang}
        onhome={controller.callbacks.home}
      />
    </li>
    {#if controller.callbacks.inbox}<li data-home-inbox-row class="md:hidden">
        <InboxRow
          selected={!current && $nav.inbox}
          waiting={badge($facts, "threads")}
          {lang}
          oninbox={controller.callbacks.inbox}
        />
      </li>{/if}
    {#if dms}{#if !flat}{@render dm(dms.self)}{/if}
      {#if conversations.length && !flat}<li class="mt-3">
          <SectionHeader title={homeText(lang, "dmConversations")} />
        </li>{/if}
      {#each conversations as { item: row, id } (id)}{#if "dm" in row}{@render dm(
            row.dm,
          )}{:else}{@render group(row.group)}{/if}{/each}{/if}
    {#if flat && dms && !conversations.length && $menuOrder.show !== "all"}<li
        data-list-order-empty
        class="px-2 py-6 text-center text-[13px] text-muted-foreground"
      >
        {showEmpty($menuOrder.show, t)}
      </li>{/if}
    <!-- The DMs you archived stay out of the list above; one row takes you to them in the Archive. -->
    {#if archivedDms}<li data-dm-archived class="mt-3">
        <RoomRow
          href="/archived"
          label={homeText(lang, "archivedDms")}
          faded
          onopen={controller.callbacks.archived}
        >
          {#snippet leading()}<Icon
              icon="archive"
              size={16}
              class="shrink-0 text-muted-foreground"
            />{/snippet}
          {#snippet trailing()}<span class="text-xs text-muted-foreground"
              >{archivedDms}</span
            >{/snippet}
        </RoomRow>
      </li>{/if}
  </ul>
</nav>
