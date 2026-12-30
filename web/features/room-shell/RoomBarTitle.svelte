<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { tick, untrack } from "svelte";
  import { isGroupBook } from "../room-scope/groupBook";
  import { CALL_THREAD } from "../../../shared/call";
  import type { Room } from "../../../shared/room";
  import type { SidebarBridge } from "../../app/sidebar";
  import { suggestionAt, threadTitle } from "../room-sidebar/model";
  import type { RoomMutations } from "../room-sidebar/session";
  import MutationStatus from "../room-sidebar/MutationStatus.svelte";
  import { dmPeer } from "../room-scope/model";
  import Icon from "../../lib/studio/Icon.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import { localTimes } from "../chat/time";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import RoomCrumbLink from "./RoomCrumbLink.svelte";
  import PlacePill from "./PlacePill.svelte";
  import type { RoomTint } from "../home/api";
  import StateBadge from "../waits/StateBadge.svelte";
  import type { ApplicationRoomList } from "../application/shellTypes";
  import { targetHref } from "../home/model";
  import {
    roomMenuTrigger,
    type OpenRoomMenu,
  } from "../app-navigation/roomMenuTrigger";
  import {
    canRenameThread,
    renamedTitle,
    renameThread,
  } from "../room-sidebar/threadActions";
  /**
   * The desktop top bar names the room, then the thread when one is open.
   * The room's name links back to the main thread. The thread's status is
   * the first of the bar's buttons on the right (RoomHeader, Gimenes msg 3102).
   * Beside the Home's list a click on the title opens the thread in its room,
   * and only the pencil right after it renames. In the room a click on the
   * title renames it, as the pencil does (Gimenes #12231). The pencil shows on
   * hover or keyboard focus, and its space is always kept, so nothing moves.
   * Enter or a click away saves, Esc puts the old title back. A device with no
   * hover has no pencil; it renames from ⋮ (RoomHeader).
   */
  let {
    room,
    thread,
    owner,
    vb,
    mainDraft = false,
    list,
    roomIcon = null,
    roomTint = null,
    lang = "pt",
    threads,
    onmenu,
  }: {
    room: Room;
    thread: string;
    owner: RoomMutations;
    vb: SidebarBridge;
    /** The main thread has an unsent draft while a different thread is open. */
    mainDraft?: boolean;
    /** Beside the Home's list (no room sidebar names the room): the room's name (a link to the room) before the title,
     *  and the title is a link to the thread in its room, without the list (Gimenes #12194). */
    list?: ApplicationRoomList;
    roomIcon?: string | null;
    /** The room's known color (the member's pick, else its icon's); null: the pill works it out (PlacePill). */
    roomTint?: RoomTint;
    lang?: "pt" | "en";
    /** The threads bar closed (B, RoomHeader): the room's name shows it over the chat when the pointer rests on it. A
     *  click still opens the room. */
    threads?: {
      enter(event: PointerEvent): void;
      leave(event: PointerEvent): void;
    };
    /** A right-click, a long press or Shift+F10 on the room's name opens the room's menu, the rail's RoomMenu
     *  (Pamela, mock 4, deco.chat room b1e9be13fb69, thread 13af137f, msg 10221): "Editar sala…" is there. */
    onmenu?: OpenRoomMenu;
  } = $props();
  const t = $derived(vb.t);
  const peer = $derived(dmPeer(room));
  const epic = $derived(room.epics.find((item) => item.id === thread));
  const suggestion = $derived(suggestionAt(room, thread));
  // A DM's own conversation is the person.
  const person = $derived(!epic && !suggestion ? peer : null);
  const face = $derived((epic ? epic.owner : person) ?? undefined);
  // A group conversation's own conversation is its people, like a DM's person (book.group, from /api/me).
  const group = $derived(
    !epic &&
      !suggestion &&
      !room.book.dm &&
      isGroupBook(room.book) &&
      thread === "main",
  );
  // The epic as drawn: a rename in flight shows at once (RoomMutations).
  const edits = untrack(() => owner.edits);
  const drawn = $derived.by(() => {
    void $edits;
    return epic ? owner.drawn(epic) : undefined;
  });
  const title = $derived(
    thread === "main" || person || group
      ? room.book.title
      : thread === CALL_THREAD
        ? t("Chat da call")
        : drawn
          ? localTimes(drawn.title)
          : (threadTitle(room, thread) ?? t("Sala principal")),
  );
  const renamable = $derived(!!epic && canRenameThread(room, thread));
  let editing = $state(false),
    draft = $state(""),
    field = $state<HTMLInputElement | null>(null),
    trigger = $state<HTMLButtonElement | null>(null);
  // Another thread, or the right to rename gone: the field closes without saving.
  $effect(() => {
    void thread;
    if (!renamable) editing = false;
    return () => (editing = false);
  });
  async function startEdit() {
    if (!renamable) return;
    draft = title ?? "";
    editing = true;
    await tick();
    field?.focus();
    field?.select();
  }
  function stopEdit(save: boolean) {
    if (!editing) return;
    editing = false;
    const next = save ? renamedTitle(draft, title ?? "") : null;
    if (next && epic)
      void renameThread(
        owner,
        epic,
        next,
        (text, action) => vb.notice?.(text, action),
        t,
      );
  }
  // A DM or a group conversation is the room already: no room name before it, and its title is no link.
  const roomHeading = $derived(!room.book.dm && !isGroupBook(room.book));
  const crumb = $derived(roomHeading && thread !== "main");
  const mainUnread = $derived(
    thread !== "main" && !!room.unread?.includes("main"),
  );
</script>

{#snippet pill()}<PlacePill
    title={room.book.title}
    tint={roomTint}
    guess={{ icon: roomIcon }}
    data-main-unread={mainUnread ? "" : undefined}
    >{#snippet icon()}<RoomAvatar
        title={room.book.title}
        icon={roomIcon}
        {lang}
        size="xs"
        surface="background"
      />{/snippet}</PlacePill
  >{/snippet}
<div
  data-room-bar-title
  class="@container flex min-w-0 flex-1 items-center gap-1 font-sans text-sm text-foreground"
>
  {#if crumb}<!-- The room's icon and name open the room, on its threads list, as a tap on a room does (Gimenes, msg
       4096). The phone's top bar uses the same link on the room's icon (RoomCrumbLink). --><span
      class="contents"
      data-room-bar-menu
      use:roomMenuTrigger={onmenu}
      ><RoomCrumbLink
        roomId={room.id}
        data-room-home
        data-inbox-crumb-link={list ? "" : undefined}
        title={room.book.title}
        class={list
          ? "flex min-w-0 max-w-56 shrink items-center rounded-md text-muted-foreground"
          : "flex min-w-0 max-w-56 shrink items-center rounded-[10px]"}
        onpointerenter={threads?.enter}
        onpointerleave={threads?.leave}
        >{#if !list}{@render pill()}{:else}<RoomAvatar
            title={room.book.title}
            icon={roomIcon}
            {lang}
            size="xs"
            surface="background"
          /><span
            data-inbox-crumb-room
            data-main-unread={mainUnread ? "" : undefined}
            class={["min-w-0 truncate px-1", mainUnread && "font-bold"]}
            >{room.book.title}</span
          >{/if}{#if mainDraft}<span
            data-main-draft
            role="img"
            aria-label={t("Rascunho não enviado")}
            class="flex shrink-0 text-warning"
            ><Icon icon="pencil-01" size={14} /></span
          >{/if}<!-- No red badge on the room's crumb, in the room or the Inbox (Gimenes, 2026-12-18): the thread rows
        and the rail carry it. --></RoomCrumbLink
      ></span
    ><Icon
      icon="chevron-right"
      size={14}
      class="shrink-0 text-subtle-foreground"
    />{/if}
  <h2
    data-thread-title
    data-room-bar-menu={roomHeading && !crumb && onmenu ? "" : undefined}
    use:roomMenuTrigger={roomHeading && !crumb ? onmenu : undefined}
    {title}
    onpointerenter={roomHeading && !crumb ? threads?.enter : undefined}
    onpointerleave={roomHeading && !crumb ? threads?.leave : undefined}
    class="m-0 flex min-w-0 items-center gap-2 text-sm font-medium"
  >
    {#if roomHeading && !crumb && !list}<!-- The room's main: its name once, the pill (thread a2bc8406). -->{@render pill()}{:else if roomHeading && !crumb}<RoomAvatar
        title={room.book.title}
        icon={roomIcon}
        {lang}
        size="xs"
        surface="background"
      />{:else if group}<Avatar
        subject={{
          kind: "group",
          people: room.members
            .filter((email) => email !== room.me)
            .map((email) => ({ email, version: vb.avatarVersion(email) })),
          label: room.book.title ?? "",
        }}
        size="xs"
        surface="background"
      />{:else if person}<!-- A thread's title has no face: the bar names the place, the row shows who opened it
        (thread a2bc8406). --><Avatar
        subject={{
          kind: "person",
          email: face,
          version: face ? vb.avatarVersion(face) : undefined,
        }}
        size="xs"
        class="size-6"
      />{/if}{#if editing}<!-- The field takes the title's place: the same gap, the pencil kept but invisible, so nothing moves on x (Gimenes #12170). No ring, border or background: plain text with a caret (Gimenes #12175). --><span
        data-thread-title-field
        class="flex h-6 min-w-0 items-center gap-1"
        ><input
          bind:this={field}
          bind:value={draft}
          data-thread-title-input
          aria-label={t("Nome da thread")}
          maxlength={200}
          autocomplete="off"
          class="m-0 h-6 min-w-2 max-w-full rounded-none border-0 bg-transparent p-0 font-sans text-sm font-medium text-foreground [field-sizing:content] outline-none"
          onkeydown={(event) => {
            if (event.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              stopEdit(true);
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              stopEdit(false);
              void tick().then(() => trigger?.focus());
            }
          }}
          onblur={() => stopEdit(true)}
        /><span
          aria-hidden="true"
          class="invisible size-5 shrink-0 [@media(hover:none)]:hidden"
        ></span></span
      >{:else if !(roomHeading && !crumb && !list)}<span
        data-thread-title-group
        class="group/title flex h-6 min-w-0 items-center gap-1"
        >{#if list && crumb}<!-- The thread in its room, without the list: a real link, so ⌘-click opens a tab (Gimenes #12194). --><a
            data-nav
            data-thread-title-link
            href={targetHref({ roomId: room.id, thread })}
            onclick={(event) => {
              // Same href as the open thread, so the shell's link handling would keep the list:
              // a plain click leaves it on purpose. ⌘-click and the like stay with the browser.
              if (
                !list ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              list.onroom();
            }}
            class="min-w-0 cursor-pointer truncate rounded-sm text-inherit no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >{title}</a
          >{:else if renamable}<!-- In the room a click on the title renames it (Gimenes #12231); Tab reaches the pencil, so the title is not a second stop. --><button
            type="button"
            tabindex="-1"
            data-thread-title-text
            class="min-w-0 cursor-text truncate border-0 bg-transparent p-0 text-left font-sans text-sm font-medium text-inherit outline-none"
            onclick={() => void startEdit()}>{title}</button
          >{:else}<span class="min-w-0 truncate">{title}</span
          >{/if}{#if renamable}<!-- Opacity, not display: its space is kept and Tab still reaches it. No pencil without hover (phone, tablet): ⋮ renames. --><button
            bind:this={trigger}
            type="button"
            data-thread-title-edit
            aria-label={t("Renomear thread")}
            title={t("Renomear thread")}
            class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground opacity-0 outline-none group-hover/title:opacity-100 group-focus-within/title:opacity-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [@media(hover:none)]:hidden"
            onclick={() => void startEdit()}
            ><Icon icon="pencil-01" size={14} /></button
          >{/if}</span
      >{/if}
  </h2>
  {#if room.book.private}<!-- A Sala privada (shared/privateRoom.ts): said beside its name, in the room and its threads. --><Badge
      variant="muted"
      data-private-room-badge
      title={t("Fora da busca e dos outros agents. Só o dono convida.")}
      ><Icon icon="lock-01" />{t("Sala privada")}</Badge
    >{/if}
  {#if roomHeading && !crumb}<StateBadge
      input={{ waits: vb.waitsIn("main"), count: vb.needsYouIn("main") }}
      {t}
    />{/if}
  {#if suggestion}<span
      class="min-w-0 shrink-[2] truncate text-xs text-muted-foreground"
      >✦ {t("sugestão do chat")}</span
    >{/if}
  <MutationStatus {owner} {t} />
</div>
