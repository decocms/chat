<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { isGroupBook } from "../room-scope/groupBook";
  import { onDestroy, tick, untrack } from "svelte";
  import DmNav from "../app-navigation/DmNav.svelte";
  import UserCenter from "../user-center/UserCenter.svelte";
  import { navRow } from "../../lib/components/navRow";
  import InboxList from "./InboxList.svelte";
  import RoomNewThread from "./RoomNewThread.svelte";
  import PinnedItems from "../pins/PinnedItems.svelte";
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
  import { epicStatus } from "./model";
  import {
    copyThreadLink,
    dismissThreadNotification,
    killThread,
    toggleThreadDone,
    type NoticeAction,
  } from "./threadActions";
  import { isSmartInboxId } from "../../../shared/dm";
  import { canKillThread } from "../../../shared/threadKill";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  import { dmPeer } from "../room-scope/model";
  import type { SidebarProps } from "../../app/sidebar";
  let {
    appNavigation,
    scopedForYou,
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
    footer,
    call,
    callPanel,
  }: SidebarProps = $props();
  const external = untrack(() => !!mutations);
  // A DM (src/dm.ts), or a group conversation (book.group, from /api/me): its sidebar is your DM list; it is only a
  // conversation (no threads, views or epics in the list).
  const dm = $derived(!!room.book.dm || isGroupBook(room.book));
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
  // The room's row opens the main thread.
  function openMain() {
    open("main");
  }
  // The threads of this room with an unsent draft on this device (composer/drafts.ts `unsent`): the inbox marks their
  // rows. Read again only when what they show changes (a draft starts or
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
  let menu = $state<{
    id: string;
    trigger: HTMLElement;
    point: MenuPoint;
    keyboard: boolean;
    seenId: number;
    at: number;
  } | null>(null);
  // The thread whose Webhooks dialog is open (ThreadMenu's "Webhooks"), "main" for the room's own conversation.
  let hooksFor = $state<string | null>(null);
  let announcement = $state("");
  // The threads as drawn: a state the menu just set shows in the inbox at once (optimistic), before the room's copy.
  const edits = untrack(() => owner.edits);
  const drawnRoom = $derived.by(() => {
    void $edits;
    // A thread killed here leaves the list at once (killThread), before the room's copy drops it.
    const epics = room.epics
      .filter((epic) => !owner.killed(epic.id))
      .map((epic) => owner.drawn(epic));
    return epics.length !== room.epics.length ||
      epics.some((epic, index) => epic !== room.epics[index])
      ? { ...room, epics }
      : room;
  });
  // Done as the row shows it (epicStatus), so the menu's item and its command agree with the row.
  const menuEpic = $derived.by(() => {
    const epic = menu && drawnRoom.epics.find((item) => item.id === menu!.id);
    return epic ? { ...epic, done: epicStatus(epic) === "done" } : undefined;
  });
  const openMenu =
    (id: string, seenId: number, at: number) =>
    (trigger: HTMLElement, point?: MenuPoint) => {
      if (!active) return;
      // From the keyboard: under the row, at its start.
      const box = trigger.getBoundingClientRect();
      menu = {
        id,
        trigger,
        point: point ?? { x: box.left + 12, y: box.bottom },
        keyboard: !point,
        seenId,
        at,
      };
    };
  // Opened from the keyboard, the focus goes back to the row. After a pointer, it does not: the row's
  // tooltip opens on focus and stays open over the list. The focus goes back after the draw: "Marcar como feita" moves
  // a row between filters, and a row that moves can lose its focus.
  function closeMenu() {
    const trigger = menu?.keyboard ? menu.trigger : null;
    menu = null;
    if (!trigger) return;
    void tick().then(() => {
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    });
  }
  function say(text: string, action?: NoticeAction) {
    if (!active) return;
    if (vb.notice) vb.notice(text, action);
    else announcement = text;
  }
</script>

<section
  bind:this={root}
  data-room-sidebar-panel
  class={cn(
    studioType,
    // A phone draws it as the threads panel, on the page's background as the home's Threads (msg 3364).
    "flex h-full min-h-[32rem] flex-col overflow-x-hidden bg-sidebar p-2 text-sm leading-5 text-sidebar-foreground max-md:bg-background",
    // Expanded, the sections take their full height and the sidebar scrolls whole.
    // A phone's title menu keeps its shortcuts and the room's row in place:
    // only the epics scroll (Gimenes #3775).
    collapsed
      ? "items-center gap-2 overflow-y-auto overscroll-contain"
      : "gap-6 overflow-y-auto overscroll-contain max-md:min-h-0 max-md:overflow-y-hidden",
    // A room on a computer: only its thread list scrolls (InboxList); the chip bar and Fixados stay put.
    !collapsed && !dm && "md:overflow-y-hidden",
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
        >{#if epic.id === "main" && peer}<Avatar
            subject={{
              kind: "person",
              email: peer,
              version: vb.avatarVersion(peer),
            }}
            size="xs"
            class="size-7"
          />{:else if epic.id === "main"}<Avatar
            subject={{
              kind: "room",
              title: room.book.title,
              picture: roomIcon,
            }}
            size="xs"
            class="size-7"
          />{:else}<Avatar
            subject={{
              kind: "person",
              email: epic.owner,
              version: epic.owner ? vb.avatarVersion(epic.owner) : undefined,
            }}
            size="xs"
            class="size-7"
          />{/if}{#if epic.tasks.length}<Progress
            value={(done / epic.tasks.length) * 100}
            aria-label={vb.t("Tarefas")}
            class="h-1 w-7"
          />{/if}<StateBadge
          input={{
            waits: vb.waitsIn(epic.id),
            count: vb.needsYouIn(epic.id),
            level: vb.notificationLevel?.(),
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
        ><Avatar
          subject={{ kind: "person", email, version: vb.avatarVersion(email) }}
          size="xs"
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
          {@render roomThreads()}
        </div>{/if}{/snippet}
    <!-- The room's threads: the main one, the views, the epics. A DM nests them under its row in the DM list. -->
    {#snippet roomThreads()}<div
        class={dm
          ? "mt-1 ml-4 flex min-h-0 flex-col gap-3 border-l border-sidebar-border pl-2"
          : "contents"}
      >
        {#if dm}{@render roomRow()}{/if}
        <InboxList
          {scopedForYou}
          room={drawnRoom}
          {thread}
          {vb}
          lang={locale?.startsWith("en") ? "en" : "pt"}
          drafts={unsent}
          {sending}
          onopen={open}
          {search}
          {onjump}
          {pinned}
          onmenu={openMenu}
          menuThread={menu?.id}
          action={room.members.includes(room.me) ? newThread : undefined}
          beforeRows={call ? callBanner : undefined}
        />
      </div>{/snippet}
    <!-- The top bar's +: Nova thread in this room (msg 4765). -->
    {#snippet newThread(fab = false)}<RoomNewThread
        {fab}
        room={room.id}
        title={room.book.title}
        known={room}
        {request}
        onopen={open}
        t={vb.t}
      />{/snippet}
    {#snippet callBanner()}{#if call}<div class="px-2 py-2 max-md:hidden">
          {@render call(false)}
        </div>{/if}{/snippet}
    <!-- Phones and DMs: the room's (or the conversation's) own row. -->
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
            >{:else}<Avatar
              subject={{
                kind: "room",
                title: room.book.title,
                picture: roomIcon,
              }}
              size="xs"
            />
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
    {#key menu}{#if menu && menuEpic}{@const epic = menuEpic}{@const {
          seenId,
          at,
        } = menu}<ThreadMenu
          {epic}
          point={menu.point}
          t={vb.t}
          onclose={closeMenu}
          oncopy={() => void copyThreadLink(room.id, epic.id, say, vb.t)}
          ondismiss={!epic.done &&
          room.members.includes(room.me) &&
          !room.dismissedThreads?.includes(epic.id)
            ? () => {
                if (!scopedForYou?.dismiss?.(epic.id, seenId, at, say))
                  void dismissThreadNotification(
                    request,
                    epic.id,
                    seenId,
                    say,
                    vb.t,
                  );
              }
            : undefined}
          onstatus={() => void toggleThreadDone(owner, epic, "menu", say, vb.t)}
          onhooks={isSmartInboxId(room.id)
            ? undefined
            : () => (hooksFor = epic.id)}
          onkill={canKillThread(epic, room.me)
            ? () => {
                const id = epic.id;
                void killThread(owner, { id }, "menu", say, vb.t, () => {
                  if (thread === id) open("main");
                });
              }
            : undefined}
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
        people={room.members.map((email) => ({ email, name: vb.name(email) }))}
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
