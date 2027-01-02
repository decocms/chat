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
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import { openBroadcastComposer } from "../broadcasts/composer";
  import { homeText, type HomeLanguage } from "../home/copy";
  import type { ConversationEntry } from "../home/model";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import type { AppNavigationSession } from "./controller";
  import ArchivedRow from "./dms/ArchivedRow.svelte";
  import DmRow from "./dms/DmRow.svelte";
  import PhonePlaces from "./dms/PhonePlaces.svelte";
  import { dmList, listOrder } from "./dms/list";
  import { slideRows } from "./dms/slide.svelte";
  import FavoriteRooms from "./FavoriteRooms.svelte";
  import NewMessage from "./NewMessage.svelte";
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
  const {
    callbacks,
    personal: { state: personal, facts },
    state: nav,
  } = $derived(controller);
  const { me, online, now } = $derived(personal.current);
  const current = () => nav.current.roomId ?? null;
  // "Você" is in the Inbox's DMs tab (`flat`), newest first as the others (msg 4594).
  const dms = $derived(dmList(me, facts.current, current(), flat));
  let list = $state.raw<HTMLElement | null>(null);
  slideRows(
    () => list?.querySelectorAll<HTMLElement>(":scope > li[data-dm]") ?? [],
    () => listOrder(dms.rows),
  );
</script>

{#snippet row(conversation: ConversationEntry)}<DmRow
    {controller}
    {conversation}
    {me}
    facts={facts.current}
    {online}
    {now}
    current={current()}
    {lang}
  />{/snippet}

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
      {#if me}<NewMessage
          {me}
          {lang}
          onconnect={callbacks.connect}
          ondismiss={callbacks.dismiss}
          ongroup={callbacks.group}
          onbroadcast={openBroadcastComposer}
        />{/if}</SidebarHeader
    >{/if}
  <!-- Favoritos only with the Inbox open (Pedro, #831): not in a room, a DM or Você. -->
  <!-- Not in the Inbox's DMs tab (`flat`): only the conversations, as the desktop app's dm_tab (Pamela, over #831 for this tab). -->
  {#if !current() && !flat}<FavoriteRooms {controller} {lang} />{/if}
  <!-- The DM rows go edge to edge (their own padding inside): the list reaches the sidebar's
       edges and the other rows keep their inset. -->
  <ul
    bind:this={list}
    class={[
      "m-0 flex min-h-0 list-none flex-col overflow-y-auto",
      "-mx-2 px-2 max-md:-mx-4 max-md:px-4 md:flex-1 md:overscroll-contain",
    ]}
  >
    <PhonePlaces {controller} {lang} />
    {#if dms.you}{@render row(dms.you)}{#if dms.rows.length}<li class="mt-3">
          <SectionHeader title={homeText(lang, "dmConversations")} />
        </li>{/if}{/if}
    {#each dms.rows as { conversation, id } (id)}{@render row(
        conversation,
      )}{/each}
    {#if me?.archived_dms}<ArchivedRow
        count={me.archived_dms}
        {lang}
        onopen={callbacks.archived}
      />{/if}
  </ul>
</nav>
