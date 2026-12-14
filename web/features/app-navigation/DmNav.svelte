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
  import Avatar from "../../lib/components/Avatar.svelte";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import {
    dmEntries,
    groupEntries,
    targetHref,
    unreadCount,
    type DmEntry,
    type GroupEntry,
  } from "../home/model";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import InboxItem from "../room-sidebar/InboxRow.svelte";
  import { dmInbox, shortAgo } from "../room-sidebar/inbox";
  import type { AppNavigationSession } from "./controller";
  import NewMessage from "./NewMessage.svelte";
  import Requests from "./Requests.svelte";
  import HomeRow from "./HomeRow.svelte";
  import InboxRow from "./InboxRow.svelte";
  import RoomRow from "./RoomRow.svelte";
  import FavoriteRooms from "./FavoriteRooms.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { roomMenuTrigger } from "./roomMenuTrigger";
  import { inboxNeedsYou, needsYouHere, NOTHING_HERE } from "../waits/model";
  import { createApplicationCopy } from "../application/copy";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import { createFlipList } from "../../lib/components/flipList";
  import { untrack } from "svelte";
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
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    /** Its own header ("Mensagens diretas" and +). The smart Inbox's sidebar (flag smart_inbox) draws one header over
     *  its two lists (SmartSidebar: Conversas | DMs, and the +), so this list has none there. */
    header?: boolean;
  } = $props();
  const personal = $derived(controller.personal.state),
    nav = $derived(controller.state),
    company = $derived(controller.company);
  const smart = $derived(!!$personal.me?.flags?.smart_inbox);
  const dms = $derived(dmEntries($personal.me));
  // "Conversas": the DMs you talked in and your group conversations (MeBook.group), newest first.
  const conversations = $derived(
    [
      ...(dms?.talked ?? []).map((entry) => ({ dm: entry, group: null })),
      ...groupEntries($personal.me).map((entry) => ({
        dm: null,
        group: entry,
      })),
    ].sort(
      (a, b) =>
        ((b.dm ?? b.group)?.room.updated_at ?? 0) -
        ((a.dm ?? a.group)?.room.updated_at ?? 0),
    ),
  );
  // A conversation with a new message goes to the top, and the rows slide there (flipList.ts).
  let list = $state<HTMLElement | null>(null);
  const order = $derived(
    conversations.map((row) => (row.dm ?? row.group)?.room.id).join(),
  );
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
  const current = $derived($nav.roomId ?? null);
  const archivedDms = $derived($personal.me?.archived_dms ?? 0);
</script>

{#snippet dm(entry: DmEntry)}
  <!-- You are always online to yourself: this page is connected. -->
  {@const online = entry.self || $personal.online[entry.email] === true}
  {@const row = dmInbox(
    entry.room,
    $personal.me?.email ?? "",
    entry.name,
    needsYouHere($personal.me, entry.room.id),
    current === entry.room.id
      ? null
      : unreadCount(entry.room, $personal.seen[entry.room.id] ?? 0),
  )}{@const title = entry.self ? homeText(lang, "you") : entry.name}
  <li
    data-dm={entry.room.id}
    data-presence={online ? "online" : "offline"}
    class="-mx-2 max-md:-mx-4"
    use:roomMenuTrigger={(trigger, point) =>
      controller.openMenu(entry.room.id, trigger, point)}
  >
    <InboxItem
      href={targetHref({ roomId: entry.room.id })}
      selected={current === entry.room.id}
      {title}
      time={entry.room.updated_at
        ? shortAgo(entry.room.updated_at, $personal.now, lang === "en")
        : null}
      strong={row.strong}
      preview={row.preview}
      badge={row.badge}
      t={createApplicationCopy(lang)}
      labels={{ you: homeText(lang, "you") }}
      onopen={() => controller.callbacks.navigate({ roomId: entry.room.id })}
    >
      {#snippet avatar()}<RoomAvatar
          size="sm"
          {title}
          person={entry}
          presence={{
            online,
            label: `${title} · ${homeText(lang, online ? "online" : "offline")}`,
          }}
          {lang}
          surface="sidebar"
          unread={null}
          busy={false}
          call={null}
        />{/snippet}
    </InboxItem>
  </li>{/snippet}

{#snippet group(entry: GroupEntry)}
  <!-- A group conversation (src/rooms.ts openGroup): an ordinary room, listed here with the DMs. Its title is the
       room's (the members' first names until someone renames it), its face two of the members (a group's Avatar). No presence
       dot: presence is a DM's (src/presence.ts). -->
  {@const names = entry.others.map((person) => person.name).join(", ")}
  {@const title = entry.room.title || names}
  {@const row = dmInbox(
    entry.room,
    $personal.me?.email ?? "",
    title,
    needsYouHere($personal.me, entry.room.id),
    current === entry.room.id
      ? null
      : unreadCount(entry.room, $personal.seen[entry.room.id] ?? 0),
    true,
  )}
  <li
    data-dm={entry.room.id}
    data-group={entry.room.id}
    class="-mx-2 max-md:-mx-4"
    use:roomMenuTrigger={(trigger, point) =>
      controller.openMenu(entry.room.id, trigger, point)}
  >
    <InboxItem
      href={targetHref({ roomId: entry.room.id })}
      selected={current === entry.room.id}
      {title}
      time={entry.room.updated_at
        ? shortAgo(entry.room.updated_at, $personal.now, lang === "en")
        : null}
      strong={row.strong}
      preview={row.preview}
      badge={row.badge}
      t={createApplicationCopy(lang)}
      labels={{ you: homeText(lang, "you") }}
      onopen={() => controller.callbacks.navigate({ roomId: entry.room.id })}
    >
      {#snippet avatar()}<Avatar
          subject={{
            kind: "group",
            people: entry.others,
            label: homeText(lang, "groupWith", { names }),
          }}
          size="sm"
        />{/snippet}
    </InboxItem>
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
        />{/if}</SidebarHeader
    >{/if}
  <!-- Favoritos only with the Inbox open (Pedro, #831): not in a room, a DM or Você. -->
  {#if !current}<FavoriteRooms {controller} {lang} />{/if}
  <!-- The DM rows go edge to edge (their own padding inside): the list reaches the sidebar's
       edges and the other rows keep their inset. -->
  <ul
    bind:this={list}
    class={[
      "m-0 flex min-h-0 list-none flex-col overflow-y-auto",
      "-mx-2 px-2 max-md:-mx-4 max-md:px-4 md:flex-1 md:overscroll-contain",
    ]}
  >
    <!-- Desktop: the Inbox row, with the threads unread for you; it slides the sidebar over to the Inbox's list
         (`/?inbox`, HomeSidebar, Gimenes's Inbox v3). -->
    <!-- As wide as a DM row's highlight (their li's -mx-2, less the row's before:inset-x-1): the hover reaches
         the same x edges and the icon keeps the DM rows' inner padding. Height untouched. -->
    <!-- The smart Inbox (flag smart_inbox) has no Inbox row: the rail's cube is the Inbox, and the sidebar's
         Conversas tab lists the threads. -->
    {#if !smart}<li data-home-inbox-desk class="-mx-1 max-md:hidden">
        <InboxRow
          selected={false}
          waiting={inboxNeedsYou($personal.me)}
          {lang}
          oninbox={controller.callbacks.inbox ?? controller.callbacks.home}
        />
      </li>{/if}
    <!-- Phone: Home, Inbox and You, where a room has its Main thread and Inbox. -->
    <li class="md:hidden">
      <!-- With an Inbox row under it, the count is on the Inbox (like a room's), not on Home. -->
      <HomeRow
        selected={!current && !$nav.inbox}
        waiting={controller.callbacks.inbox
          ? NOTHING_HERE
          : inboxNeedsYou($personal.me)}
        {lang}
        onhome={controller.callbacks.home}
      />
    </li>
    {#if controller.callbacks.inbox}<li data-home-inbox-row class="md:hidden">
        <InboxRow
          selected={!current && $nav.inbox}
          waiting={inboxNeedsYou($personal.me)}
          {lang}
          oninbox={controller.callbacks.inbox}
        />
      </li>{/if}
    {#if dms}{@render dm(dms.self)}
      {#if conversations.length}<li class="mt-3">
          <SectionHeader title={homeText(lang, "dmConversations")} />
        </li>{/if}
      {#each conversations as row ((row.dm ?? row.group)?.room.id)}{#if row.dm}{@render dm(
            row.dm,
          )}{:else if row.group}{@render group(row.group)}{/if}{/each}{/if}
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
