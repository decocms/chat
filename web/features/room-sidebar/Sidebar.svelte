<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import DmNav from "../app-navigation/DmNav.svelte";
  import UserCenter from "../user-center/UserCenter.svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import { navRow } from "../../lib/components/navRow";
  import InboxList from "./InboxList.svelte";
  import PinnedItems from "../pins/PinnedItems.svelte";
  import RoomMark from "./RoomMark.svelte";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import { studioType } from "../../lib/components/type";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Progress from "../../lib/studio/Progress.svelte";
  import { cn } from "../../lib/studio/utils";
  import StateBadge from "../waits/StateBadge.svelte";
  import Count from "../../lib/components/Count.svelte";
  import AgentPresenceRows from "./AgentPresenceRows.svelte";
  import MutationStatus from "./MutationStatus.svelte";
  import { createRoomMutations } from "./session";
  import ThreadMenu from "./ThreadMenu.svelte";
  import HooksDialog from "../hooks/HooksDialog.svelte";
  import MainThreadActions from "../room-shell/MainThreadActions.svelte";
  import { epicStatus, threadMenuStatus } from "./model";
  import { copyThreadLink } from "./threadActions";
  import { readable } from "svelte/store";
  import { isFavorite } from "../home/model";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  import type { Epic } from "../../../shared/room";
  import { dmPeer } from "../room-scope/model";
  import type { SidebarProps } from "../../app/sidebar";
  let {
    appNavigation,
    room,
    thread,
    friends = [],
    search,
    onjump,
    vb,
    drafts,
    send,
    request,
    onopen,
    pins,
    onopenpinfile,
    onopenpinapp,
    activePinApp,
    collapsed = false,
    roomIcon,
    locale,
    mutations,
    presence = { agents: [], sandboxes: [] },
    ontogglerail = () => {},
    onrenameroom = () => {},
    onopenside = () => {},
    mountSheetHandle,
    hideSheetHandle = false,
    footer,
    call,
    callPanel,
  }: SidebarProps = $props();
  const external = untrack(() => !!mutations);
  // A DM (src/dm.ts): its sidebar is your DM list; the DM is only a conversation (no threads, views or epics).
  const dm = $derived(!!room.book.dm);
  const peer = $derived(dmPeer(room));
  const owner = untrack(
    () => mutations ?? createRoomMutations(room.me, room.id),
  );
  let active = true;
  let root = $state<HTMLElement | null>(null);
  $effect(() => owner.sync(room, request));
  onDestroy(() => {
    active = false;
    if (!external) owner.dispose();
  });
  function open(id: string) {
    if (active) onopen(id);
  }
  // The room's name (desktop) and the room's row (phones) open the main thread.
  function openMain() {
    open("main");
  }
  // The threads of this room with an unsent draft on this device (composer/drafts.ts `unsent`): the inbox marks their
  // rows, and the room's name marks the main thread. Read again only when what they show changes (a draft starts or
  // ends, a composer leaves the screen) or the open thread changes, not on each key: the same Map comes back while
  // nothing changed, so the inbox does not draw its rows again.
  const unsentChanges = untrack(() => drafts?.unsentChanges);
  const unsent = $derived.by(() => {
    void $unsentChanges;
    void thread;
    return drafts?.unsent(room.me, room.id);
  });
  // When you last sent in each thread, before the room echoes it: the inbox moves that row to the top at once.
  const sendingChanges = untrack(() => drafts?.sendingChanges);
  const sending = $derived.by(() => {
    void $sendingChanges;
    return drafts?.sending(room.me, room.id);
  });
  /** The main conversation has a message you have not seen: its name is bolder, like a thread's (Valls). */
  const mainUnread = $derived(
    thread !== "main" && !!room.unread?.includes("main"),
  );
  // A thread row's menu (ThreadMenu): a right-click, a long press or Shift+F10 on the row (roomMenuTrigger).
  // The room's name on top opens the same menu for the main thread.
  let menu = $state<{
    id: string;
    trigger: HTMLElement;
    point: MenuPoint;
    keyboard: boolean;
  } | null>(null);
  // The thread whose Webhooks dialog is open (ThreadMenu's "Webhooks"), "main" for the room's own conversation.
  let hooksFor = $state<string | null>(null);
  let announcement = $state("");
  // The threads as drawn: a state the menu just set shows in the inbox at once (optimistic), before the room's copy.
  const edits = untrack(() => owner.edits);
  const drawnRoom = $derived.by(() => {
    void $edits;
    const epics = room.epics.map((epic) => owner.drawn(epic));
    return epics.some((epic, index) => epic !== room.epics[index])
      ? { ...room, epics }
      : room;
  });
  // Done as the row shows it (epicStatus), so the menu's item and its command agree with the row.
  const menuEpic = $derived.by(() => {
    const epic = menu && drawnRoom.epics.find((item) => item.id === menu!.id);
    return epic ? { ...epic, done: epicStatus(epic) === "done" } : undefined;
  });
  // What the menu is about: that thread, or the room's main thread (never done).
  const menuTarget = $derived(
    menu?.id === "main"
      ? { id: "main", title: room.book.title, done: false }
      : menuEpic,
  );
  const openMenu =
    (id: string) => (trigger: HTMLElement, point?: MenuPoint) => {
      if (!active) return;
      // From the keyboard: under the row, at its start.
      const box = trigger.getBoundingClientRect();
      menu = {
        id,
        trigger,
        point: point ?? { x: box.left + 12, y: box.bottom },
        keyboard: !point,
      };
    };
  // The room's star, for the main thread's menu: the same state and action as the bar's star (FavoriteStar).
  const favoriteNav = untrack(() => appNavigation?.controller);
  const favoritePersonal = favoriteNav
    ? favoriteNav.personal.state
    : readable(undefined);
  const favoriteStarred = favoriteNav
    ? favoriteNav.rooms.starred
    : readable(undefined);
  const favoriteRoom = $derived(
    $favoritePersonal?.me?.books.find((book) => book.id === room.id),
  );
  const favoriteOn = $derived(
    !!favoriteRoom && isFavorite(favoriteRoom, $favoriteStarred),
  );
  // The main thread's menu: the room's star, link and webhooks. A DM has none (it is a conversation, not a room).
  const mainMenu = $derived(dm ? undefined : openMenu("main"));
  // Opened from the keyboard, the focus goes back to the row. After a pointer, it does not: the row's
  // tooltip opens on focus and stays open over the list.
  function closeMenu() {
    const trigger = menu?.keyboard ? menu.trigger : null;
    menu = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }
  function say(text: string) {
    if (!active) return;
    if (vb.notice) vb.notice(text);
    else announcement = text;
  }
  /** Done (its open tasks close, like "Mark as done"), or open again. */
  async function toggleDone(epic: Epic) {
    const reopen = !!epic.done;
    const ok = await owner.edit(threadMenuStatus(epic));
    say(
      vb.t(
        reopen
          ? ok
            ? "Thread reaberta"
            : "Não deu pra reabrir a thread. Tente de novo."
          : ok
            ? "Thread marcada como feita"
            : "Não deu pra marcar como feita. Tente de novo.",
      ),
    );
  }
  function sheetHandle(node: HTMLElement) {
    return { destroy: mountSheetHandle?.(node) };
  }
</script>

<section
  bind:this={root}
  data-room-sidebar-panel
  class={cn(
    studioType,
    "flex h-full min-h-[32rem] flex-col overflow-x-hidden bg-sidebar p-2 text-sm leading-5 text-sidebar-foreground",
    // Expanded, the sections take their full height and the sidebar scrolls whole.
    // A phone's title menu keeps its shortcuts and the room's row in place:
    // only the epics scroll (Gimenes #3775).
    collapsed
      ? "items-center gap-2 overflow-y-auto overscroll-contain"
      : // The section titles stick under the room's name bar (52px, less the sidebar's 8px padding).
        "gap-6 overflow-y-auto overscroll-contain max-md:min-h-0 max-md:overflow-y-hidden",
    // A room on a computer: only its thread list scrolls (InboxList); the name, the chip bar and Fixados stay put.
    !collapsed && !dm && "md:overflow-y-hidden",
    !collapsed && !(dm && appNavigation) && "md:[--sidebar-sticky-top:2.75rem]",
  )}
>
  {#if collapsed}
    <IconButton
      label={vb.t("Abrir menu")}
      tooltipSide="right"
      size="icon"
      aria-expanded="false"
      onclick={ontogglerail}><Icon icon="layout-left" /></IconButton
    >
    <IconButton
      href="/"
      data-nav
      label={vb.t("Suas salas")}
      tooltipSide="right"
      size="icon"><Icon icon="arrow-left" /></IconButton
    >
    {#if call}{@render call(true)}{/if}
    {#each [{ id: "main", title: room.book.title, tasks: [], owner: undefined }, ...room.epics.filter((epic) => !epic.done || epic.id === thread)] as epic (epic.id)}
      {@const done = epic.tasks.filter((task) => task.done).length}
      <Button
        variant={thread === epic.id ? "secondary" : "ghost"}
        class="relative h-auto flex-col gap-1 rounded-lg p-1"
        aria-current={thread === epic.id ? "page" : undefined}
        title={epic.title}
        onclick={(event) => {
          if (event.currentTarget.isConnected) open(epic.id);
        }}
        >{#if epic.id === "main" && peer}<PersonAvatar
            email={peer}
            version={vb.avatarVersion(peer)}
            class="size-7"
          />{:else if epic.id === "main"}<RoomMark
            title={room.book.title}
            src={roomIcon}
            class="size-7"
          />{:else}<PersonAvatar
            email={epic.owner}
            version={epic.owner ? vb.avatarVersion(epic.owner) : undefined}
            class="size-7"
          />{/if}{#if epic.tasks.length}<Progress
            value={(done / epic.tasks.length) * 100}
            aria-label={vb.t("Tarefas")}
            class="h-1 w-7"
          />{/if}<StateBadge
          input={{
            waits: vb.waitsIn(epic.id),
            count: vb.needsYouIn(epic.id),
          }}
          t={vb.t}
          size="tray"
          class="absolute -top-1 -right-1"
        /></Button
      >
    {/each}
    <!-- No + for a new thread (Gimenes #4286): a thread starts from a message. -->
    {#if room.requests?.length}<Button
        variant="outline"
        size="sm"
        title={vb.t("{n} pedindo pra entrar", { n: room.requests.length })}
        onclick={ontogglerail}>+{room.requests.length}</Button
      >{/if}
    {#each room.members.slice(0, 8) as email}<span
        role="img"
        aria-label={`${vb.name(email)}${room.online.includes(email) ? ` · ${vb.t("online")}` : ""}`}
        class={room.online.includes(email)
          ? "relative flex rounded-full ring-2 ring-brand"
          : "relative flex rounded-full"}
        ><PersonAvatar
          {email}
          version={vb.avatarVersion(email)}
          class="size-7"
        /></span
      >{/each}
    <MutationStatus {owner} t={vb.t} />
    {#if footer || callPanel}<div class="mt-auto shrink-0 pt-2 max-md:hidden">
        {#if callPanel}<div class="flex justify-center pb-2 empty:hidden">
            {@render callPanel(true)}
          </div>{/if}
        {@render footer?.(true)}
      </div>{/if}
  {:else}
    {#if !hideSheetHandle}<button
        type="button"
        use:sheetHandle
        aria-label={vb.t("Fechar")}
        class="mx-auto h-5 w-12 shrink-0 cursor-pointer rounded-full border-0 bg-muted md:hidden"
        onclick={onopenside}
      ></button>{/if}
    <!-- Desktop: the room's name on top is the main thread (Gimenes #3989). It stays in place while the rest of the
         sidebar scrolls under it, the whole row opens the main thread with only the pointer, and it has no ✎: the
         room's row menu (right-click) renames the room (Gimenes #6099). -->
    {#if !(dm && appNavigation)}<SidebarHeader
        class="sticky -top-2 z-20 -mb-3 bg-sidebar max-md:hidden"
        ><button
          type="button"
          data-room-home
          use:roomMenuTrigger={mainMenu}
          aria-keyshortcuts={mainMenu ? "Shift+F10" : undefined}
          aria-current={thread === "main" ? "page" : undefined}
          class={cn(
            "flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 text-left font-sans text-sidebar-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mainMenu &&
              "pointer-coarse:select-none [-webkit-touch-callout:none]",
            menu?.id === "main" && "bg-sidebar-accent",
          )}
          title={room.book.summary
            ? `${room.book.title}\n${room.book.summary}`
            : room.book.title}
          onclick={(event) => {
            if (event.currentTarget.isConnected) openMain();
          }}
        >
          <RoomMark title={room.book.title} src={roomIcon} />
          <h2
            data-main-unread={mainUnread ? "" : undefined}
            class={cn(
              "m-0 min-w-0 flex-1 truncate text-sm",
              mainUnread ? "font-bold" : "font-semibold",
            )}
          >
            {room.book.title}
          </h2>
          {@render mainDraft()}
          <StateBadge
            input={{ waits: vb.waitsIn("main"), count: vb.needsYouIn("main") }}
            t={vb.t}
          />
        </button><!-- In a thread: the room's actions right after its name, which is cut first (Gimenes msg 10096). In the main
             thread they are in the top bar only (RoomHeader). -->{#if thread !== "main" && !dm}<MainThreadActions
            roomId={room.id}
            {vb}
            {appNavigation}
            current={() => active}
            compact
          />{/if}</SidebarHeader
      >{/if}
    <!-- The main thread holds an unsent draft and is not the open thread: the pencil of the inbox's rows (InboxRow). -->
    {#snippet mainDraft()}{#if thread !== "main" && unsent?.has("main")}<span
          data-main-draft
          role="img"
          aria-label={vb.t("Rascunho não enviado")}
          class="flex shrink-0 text-warning"
          ><Icon icon="pencil-01" size={14} /></span
        >{/if}{/snippet}
    <!-- No This room | All rooms tabs: the phone's Home lists every room (Gimenes #4071). -->
    {@render thisRoom()}
    {#snippet thisRoom()}{#if dm && appNavigation}<!-- A DM is only a conversation: its row, no threads, views or epics under it. -->
        <DmNav
          controller={appNavigation.controller}
          lang={appNavigation.lang}
        />{:else}<!-- Its full height, like Pinned and People below: the sidebar scrolls whole (one scroll, never two). -->
        <div
          class="flex shrink-0 flex-col gap-3 max-md:min-h-0 max-md:shrink md:min-h-0 md:flex-1 md:shrink"
        >
          {#if call}<div class="max-md:hidden">
              {@render call(false)}
            </div>{/if}{@render roomThreads()}
        </div>{/if}{/snippet}
    <!-- The room's threads: the main one, the views, the epics. A DM nests them under its row in the DM list. -->
    {#snippet roomThreads()}<div
        class={dm
          ? "mt-1 ml-4 flex min-h-0 flex-col gap-3 border-l border-sidebar-border pl-2"
          : "contents"}
      >
        {#if dm}{@render roomRow()}{/if}
        <InboxList
          room={drawnRoom}
          {thread}
          {vb}
          drafts={unsent}
          {sending}
          onopen={open}
          {search}
          {onjump}
          {pinned}
          onmenu={openMenu}
          menuThread={menu?.id}
        />
      </div>{/snippet}
    <!-- Phones and DMs: the room's (or the conversation's) own row. On a desktop room the name in the header is the main thread. -->
    <!-- The room's row: its name, ✎ right after it, and on phones your avatar at the end (Gimenes #4108). -->
    {#snippet roomRow()}<div
        class={cn(
          "group/room flex shrink-0 items-center gap-1",
          !dm && "md:hidden",
        )}
      >
        <button
          type="button"
          data-room-title
          aria-current={thread === "main" ? "page" : undefined}
          class={navRow({ class: "w-auto" })}
          onclick={(event) => {
            if (event.currentTarget.isConnected) openMain();
          }}
        >
          {#if dm}<Icon
              icon="message-circle-01"
              size={16}
              class="shrink-0 text-muted-foreground"
            /><span class="min-w-0 truncate">{vb.t("Conversa")}</span
            >{:else}<RoomMark title={room.book.title} src={roomIcon} />
            <span
              data-main-unread={mainUnread ? "" : undefined}
              class={cn("min-w-0 truncate", mainUnread && "font-bold")}
              >{room.book.title}</span
            >{/if}
          <StateBadge
            input={{ waits: vb.waitsIn("main"), count: vb.needsYouIn("main") }}
            t={vb.t}
          />
        </button>
        <IconButton
          label={vb.t("Editar sala")}
          size="icon-xs"
          tooltipSide="bottom"
          class="shrink-0 text-muted-foreground hover:text-sidebar-foreground md:hidden"
          onclick={onrenameroom}><Icon icon="pencil-01" /></IconButton
        >
      </div>{/snippet}
    <!-- Pinned under the threads, on a phone too (Gimenes #6117). People & agents is a pane beside the chat. A DM has neither. -->
    {#snippet pinned()}<PinnedItems
        {room}
        session={pins}
        {send}
        {request}
        onopenfile={onopenpinfile}
        onopenapp={onopenpinapp}
        activeApp={activePinApp}
        t={vb.t}
      />{/snippet}
    <MutationStatus {owner} t={vb.t} />
    {#key menu}{#if menu && menuTarget}{@const target =
          menuTarget}{@const epic = menuEpic}<ThreadMenu
          epic={target}
          point={menu.point}
          t={vb.t}
          onclose={closeMenu}
          favorite={target.id === "main" && favoriteNav && favoriteRoom
            ? {
                on: favoriteOn,
                toggle: () => favoriteNav.favorite(room.id, !favoriteOn),
              }
            : undefined}
          oncopy={() => void copyThreadLink(room.id, target.id, say, vb.t)}
          onstatus={epic ? () => void toggleDone(epic) : undefined}
          onhooks={() => (hooksFor = target.id)}
        />{/if}{/key}
    {#if hooksFor}<HooksDialog
        open
        onOpenChange={(open) => {
          if (!open) hooksFor = null;
        }}
        roomId={room.id}
        thread={hooksFor}
        t={vb.t}
        ago={vb.ago}
      />{/if}
    <p role="status" aria-live="polite" class="sr-only">{announcement}</p>
    <!-- Desktop: your Claude, then you (the account menu), at the foot of the sidebar; you're not in People. -->
    {#snippet selfRows()}<!-- Your own agents (context, ✻), right under your agent. -->
      <div class="px-1.5 empty:hidden">
        <AgentPresenceRows
          {presence}
          email={room.me}
          me={room.me}
          t={vb.t}
          name={vb.name}
          ago={vb.ago}
          {locale}
        />
      </div>{/snippet}
    {#snippet panelAbove()}{@render callPanel?.(false)}{/snippet}
    <UserCenter above={callPanel ? panelAbove : undefined}>
      {#if footer}{@render footer(
          false,
          selfRows,
        )}{:else}{@render selfRows()}{/if}
    </UserCenter>
  {/if}
</section>
