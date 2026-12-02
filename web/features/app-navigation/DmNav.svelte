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
    dmEntries,
    targetHref,
    unreadCount,
    waitsByRoom,
    type DmEntry,
  } from "../home/model";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import InboxItem from "../room-sidebar/InboxRow.svelte";
  import { dmInbox, shortAgo } from "../room-sidebar/inbox";
  import { sidebarInbox } from "../room-sidebar/inboxFlag";
  import type { AppNavigationSession } from "./controller";
  import NewMessage from "./NewMessage.svelte";
  import Requests from "./Requests.svelte";
  import HomeRow from "./HomeRow.svelte";
  import InboxRow from "./InboxRow.svelte";
  import RoomLink from "./RoomLink.svelte";
  import RoomRow from "./RoomRow.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { roomMenuTrigger } from "./roomMenuTrigger";
  import { inboxCount } from "../waits/model";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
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
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
  } = $props();
  const personal = $derived(controller.personal.state),
    nav = $derived(controller.state),
    company = $derived(controller.company);
  const dms = $derived(dmEntries($personal.me));
  const waits = $derived(waitsByRoom($personal.me?.waits ?? []));
  const current = $derived($nav.roomId ?? null);
  const archivedDms = $derived($personal.me?.archived_dms ?? 0);
  /** The flag sidebarInbox (src/flags.ts): DMs as inbox rows (InboxRow); off, the rows of today. */
  const inbox = $derived(sidebarInbox($personal.me));
</script>

{#snippet dm(entry: DmEntry)}
  <!-- You are always online to yourself: this page is connected. -->
  {@const online = entry.self || $personal.online[entry.email] === true}
  <li
    data-dm={entry.room.id}
    data-presence={online ? "online" : "offline"}
    class={inbox ? "-mx-2 max-md:-mx-4" : undefined}
    use:roomMenuTrigger={(trigger, point) =>
      controller.openMenu(entry.room.id, trigger, point)}
  >
    {#if inbox}{@const row = dmInbox(
        entry.room,
        $personal.me?.email ?? "",
        entry.name,
        waits.get(entry.room.id) ?? [],
        current === entry.room.id
          ? null
          : unreadCount(entry.room, $personal.seen[entry.room.id] ?? 0),
      )}{@const title = entry.self
        ? homeText(lang, "you")
        : entry.name}<InboxItem
        href={targetHref({ roomId: entry.room.id })}
        selected={current === entry.room.id}
        {title}
        time={entry.room.updated_at
          ? shortAgo(entry.room.updated_at, $personal.now, lang === "en")
          : null}
        strong={!!row.signal}
        preview={row.preview}
        signal={row.signal}
        labels={{
          you: homeText(lang, "you"),
          need: homeText(lang, "mentionsYou"),
          mention: homeText(lang, "mentionsYou"),
        }}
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
            waits={[]}
            call={null}
          />{/snippet}
      </InboxItem>{:else}<RoomLink
        room={entry.room}
        dm={entry}
        selfLabel={homeText(lang, "you")}
        {online}
        seen={$personal.seen[entry.room.id] ?? 0}
        waits={waits.get(entry.room.id) ?? []}
        now={$personal.now}
        {lang}
        selected={current === entry.room.id}
        onnavigate={controller.callbacks.navigate}
      />{/if}
  </li>{/snippet}

<nav
  aria-label={homeText(lang, "dms")}
  data-dm-nav
  use:keepRow
  class={[
    // Its own type: the home's aside inherits the shell's leading-6 (24px), a DM's room sidebar leading-5 (20px).
    // Inherited, every row was 4px taller at home, so Inbox ↔ Você moved the list (Gimenes).
    "flex min-h-0 flex-col gap-3 font-sans text-sm leading-5",
    inbox && "md:shrink-0",
  ]}
>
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
      />{/if}</SidebarHeader
  >
  <!-- With sidebarInbox the DM rows go edge to edge (their own padding inside): the list reaches the sidebar's
       edges and the other rows keep their inset. -->
  <ul
    class={[
      "m-0 flex min-h-0 list-none flex-col overflow-y-auto",
      // With the inbox the desktop sidebar scrolls whole, so the list runs behind the user center (like a room's).
      inbox
        ? "-mx-2 px-2 max-md:-mx-4 max-md:px-4 md:overflow-visible"
        : "gap-0.5 p-0",
    ]}
  >
    <!-- Desktop: Home is the Caixa de entrada (Gimenes #3967), one row with its count. -->
    <li data-home-inbox-desk class="max-md:hidden">
      <InboxRow
        selected={!current}
        waits={inboxCount($personal.me?.waits ?? [])}
        {lang}
        oninbox={controller.callbacks.home}
      />
    </li>
    <!-- Phone: Home, Inbox and You, where a room has its Main thread and Inbox. -->
    <li class="md:hidden">
      <!-- With an Inbox row under it, the count is on the Inbox (like a room's), not on Home. -->
      <HomeRow
        selected={!current && !$nav.inbox}
        waits={controller.callbacks.inbox
          ? 0
          : inboxCount($personal.me?.waits ?? [])}
        {lang}
        onhome={controller.callbacks.home}
      />
    </li>
    {#if controller.callbacks.inbox}<li data-home-inbox-row class="md:hidden">
        <InboxRow
          selected={!current && $nav.inbox}
          waits={inboxCount($personal.me?.waits ?? [])}
          {lang}
          oninbox={controller.callbacks.inbox}
        />
      </li>{/if}
    {#if dms}{@render dm(dms.self)}
      {#if dms.talked.length}<li class="mt-3">
          <SectionHeader title={homeText(lang, "dmConversations")} />
        </li>{/if}
      {#each dms.talked as entry (entry.room.id)}{@render dm(entry)}{/each}{/if}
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
