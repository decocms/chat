<script lang="ts">
  import { tick, untrack } from "svelte";
  import { get } from "svelte/store";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Snackbar from "../../lib/components/Snackbar.svelte";
  import Command from "../../lib/studio/Command.svelte";
  import CommandEmpty from "../../lib/studio/CommandEmpty.svelte";
  import CommandGroup from "../../lib/studio/CommandGroup.svelte";
  import CommandInput from "../../lib/studio/CommandInput.svelte";
  import CommandItem from "../../lib/studio/CommandItem.svelte";
  import CommandList from "../../lib/studio/CommandList.svelte";
  import CommandShortcut from "../../lib/studio/CommandShortcut.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import ComposerForm from "../composer/ComposerForm.svelte";
  import type { ComposerUpload } from "../composer/types";
  import type { ChatBridge } from "../../app/chatTypes";
  import { roomIcon, type RoomSummary } from "../home/model";
  import {
    mentionColleagues,
    mentionRooms,
    roomAvatarVersion,
    roomName,
  } from "../room-scope/model";
  import { CONFIRM_MS } from "../optimistic";
  import type { AgentsResult, MeResult } from "../../../shared/schemas";
  import type { RoomStateEvent } from "../../../shared/events";
  import { threadRooms, type RunRoomCommand } from "./newThread";
  import {
    cycleRoom,
    defaultRoom,
    LAUNCHER_THREAD,
    launcherDrafts,
    launcherKey,
    newThreadTarget,
    pickerGroups,
    RECENT_SLOTS,
    rememberedRoom,
    rememberRoom,
    threadRequest,
  } from "./newThreadLauncher";
  import { loadLauncherRoom, type LauncherRoom } from "./newThreadRoom";
  import { KBD_CLASS } from "./shortcut";

  /**
   * "Nova thread" (approved mock v2, Viktor, deco.chat b1e9be13fb69): a dialog in the middle of a computer's
   * screen, a bottom drawer on a phone (MOBILE_QUERY). Its composer is the room's own (ComposerForm), bound to the
   * picked room: the @ list (people, agents, #rooms), files, the + menu, emoji and dictation work as in the room. From
   * the Inbox (its + menu, ⌥⌘N) the room is a picker at the header's right: the room on screen or the one you opened
   * last, then search, Recentes (⌘1…⌘9) and Outras salas; ⌘↑ / ⌘↓ step through the rooms without leaving the text,
   * and the composer binds to each room (one draft per room). From a room's + the room is fixed. The composer writes
   * to the room's main; its send first makes the thread, then goes into it (newThreadLauncher.ts threadRequest).
   * Enter opens the thread; ⌘Enter keeps you where you are, with "Thread criada em X · Abrir". Esc closes; the
   * drafts stay while the tab lives.
   */
  let {
    me,
    t,
    locale,
    phone,
    mac,
    shortcut,
    onScreen,
    run,
    readRoom,
    readAgents,
    upload,
    openThread,
  }: {
    me: MeResult;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    locale: string;
    /** A phone's width: the drawer in place of the dialog. */
    phone: boolean;
    /** ⌘ is the modifier (a Mac), else Ctrl. */
    mac: boolean;
    /** The keys that open it, as this computer writes them (⌥⌘N). */
    shortcut: string;
    /** The room on screen, if any: the picker starts on it. */
    onScreen: string | null;
    /** A room's commands over the content API (the room is not open). */
    run: (room: string) => RunRoomCommand;
    /** A room's snapshot and agents over HTTP (newThreadRoom.ts). */
    readRoom: (room: string) => Promise<RoomStateEvent | null>;
    readAgents: (room: string) => Promise<AgentsResult>;
    /** A room's file upload (the composer's files). */
    upload: (room: string) => ComposerUpload;
    /** A thread made from the Inbox, beside the Inbox's list. */
    openThread: (room: string, thread: string) => void;
  } = $props();

  const target = $derived($newThreadTarget);
  const fixed = $derived(target?.mode === "room" ? target : null);
  const rooms = $derived(threadRooms(me.books));
  const groups = $derived(pickerGroups(rooms));
  const order = $derived([...groups.recent, ...groups.others].map((r) => r.id));
  const mod = $derived(mac ? "⌘" : "Ctrl+");

  let room = $state<string | null>(null),
    /** The room the launcher opened on: the picker marks it "atual". */
    initial = $state<string | null>(null),
    bound = $state<LauncherRoom | null>(null),
    loading = $state(false),
    unreadable = $state(false),
    failed = $state(false),
    picking = $state(false),
    switched = $state<{ room: string; key: string } | null>(null),
    made = $state<{ title: string; open: () => void } | null>(null),
    host = $state<HTMLElement | null>(null);
  /** A computer's dialog sits in the middle of the screen; the @ list opens above it (over the scrim, never over its
   *  header) when the screen has room there for the list's 256 px, else under the field. */
  let viewportHeight = $state(
    typeof window === "undefined" ? 900 : window.innerHeight,
  );
  const roomAbove = $derived(viewportHeight >= 720);
  $effect(() => {
    const resize = () => (viewportHeight = window.innerHeight);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  });
  /** ⌘Enter sent this one: make the thread and stay. A plain Enter or the send button: open it. */
  let stay = false,
    reads = 0;

  const open = $derived(!!target);
  const where = $derived(fixed ? fixed.room : room);
  const picked = $derived(
    fixed ? null : (rooms.find((one) => one.id === room) ?? null),
  );
  const roomTitle = $derived(fixed ? fixed.title : (picked?.title ?? ""));

  // Opening: the Inbox's launcher comes back on the room that Esc kept (its draft has text), else on the room on screen.
  $effect(() => {
    const now = target;
    if (!now) return;
    untrack(() => {
      initial = now.mode === "room" ? now.room : defaultRoom(rooms, onScreen);
      const kept = rememberedRoom();
      room =
        now.mode === "room"
          ? now.room
          : kept && rooms.some((one) => one.id === kept)
            ? kept
            : initial;
      failed = picking = false;
      switched = null;
    });
  });

  // The composer's room: read once per pick (a room's + passes its open room), never a socket of its own.
  $effect(() => {
    const id = where,
      now = target;
    if (!id || !now) return;
    untrack(() => {
      const read = ++reads;
      // A room's +: the open room at once (typing starts right away); its agents fill the @ list when they come.
      const known =
        now.mode === "room" && now.known?.id === id ? now.known : null;
      bound =
        bound?.room.id === id
          ? bound
          : known
            ? { room: known, agents: [], agentsByFull: {} }
            : null;
      if (known) void focusField();
      loading = !bound;
      unreadable = false;
      void loadLauncherRoom(
        id,
        me.email,
        { room: readRoom, agents: readAgents },
        now.mode === "room" ? now.known : null,
      ).then((value) => {
        if (read !== reads) return;
        loading = false;
        const typing = bound?.room.id === id;
        bound = value ?? (typing ? bound : null);
        unreadable = !bound;
        if (value && !typing) void focusField();
      });
    });
  });

  const bridge = $derived<ChatBridge | null>(
    bound
      ? {
          t,
          locale,
          name: (email) => roomName(bound!.room, me, email),
          knownNames: Object.fromEntries(
            me.friends
              .filter((friend) => friend.name)
              .map((friend) => [friend.email, friend.name!]),
          ),
          avatarVersion: (email) => roomAvatarVersion(bound!.room, me, email),
          ago: () => "",
          hhmm: () => "",
          waiting: () => false,
        }
      : null,
  );

  // The room's commands, through threadRequest: the message (or poll) first makes the thread, then goes into it.
  const request = $derived.by(() => {
    const now = target,
      id = where;
    if (!now || !id) return null;
    const scope = { account: me.email, roomId: id, thread: LAUNCHER_THREAD };
    return threadRequest(now.mode === "room" ? now.run : run(id), {
      fallbackTitle: t("Thread"),
      ...(now.mode === "inbox" ? { via: "inbox" as const } : {}),
      made: (thread, clientId) => done(now, id, thread, clientId, scope),
      failed: (clientId) => refused(clientId, scope),
    });
  });

  function done(
    now: NonNullable<typeof target>,
    id: string,
    thread: string,
    clientId: string | undefined,
    scope: { account: string; roomId: string; thread: string },
  ) {
    const title = roomTitle,
      staying = stay;
    stay = false;
    rememberRoom(null);
    // The message is in the new thread; its row in this composer's outbox (the room's main) never gets the room's
    // copy: it goes once it has failed as unconfirmed. Nothing shows it meanwhile.
    if (clientId)
      setTimeout(
        () => launcherDrafts.entry(scope).discard(clientId),
        CONFIRM_MS + 1000,
      );
    if (get(newThreadTarget) === now) newThreadTarget.set(null);
    const openIt =
      now.mode === "room"
        ? () => now.onopen(thread)
        : () => openThread(id, thread);
    if (!staying) return openIt();
    made = { title, open: openIt };
  }

  // A refused thread or message: the text comes back to the box, as nothing was made (the room keeps no copy).
  function refused(
    clientId: string | undefined,
    scope: { account: string; roomId: string; thread: string },
  ) {
    stay = false;
    failed = true;
    void tick().then(() => {
      const entry = launcherDrafts.entry(scope);
      const item = clientId
        ? get(entry.outbox).find((one) => one.clientId === clientId)
        : undefined;
      if (!item) return;
      if (!get(entry.state).text) entry.edit(item.text);
      entry.discard(item.clientId);
    });
  }

  function close() {
    const id = where;
    if (!fixed) {
      const text = id
        ? get(
            launcherDrafts.entry({
              account: me.email,
              roomId: id,
              thread: LAUNCHER_THREAD,
            }).state,
          ).text
        : "";
      rememberRoom(text.trim() ? id : null);
    }
    picking = false;
    newThreadTarget.set(null);
  }

  async function focusField() {
    await tick();
    const field = host?.querySelector<HTMLTextAreaElement>(
      "[data-composer] textarea",
    );
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }

  // The text goes with you to the room you pick (a draft of its own there stays); files stay in their room, as they
  // were uploaded to it.
  function carry(from: string | null, to: string) {
    if (!from || from === to) return;
    const scope = (roomId: string) => ({
      account: me.email,
      roomId,
      thread: LAUNCHER_THREAD,
    });
    const before = launcherDrafts.entry(scope(from)),
      after = launcherDrafts.entry(scope(to));
    const text = get(before.state).text;
    if (!text || get(after.state).text) return;
    after.edit(text);
    before.edit("");
  }

  function pick(id: string, how: string) {
    carry(room, id);
    room = id;
    picking = false;
    failed = false;
    switched = { room: id, key: how };
    const shown = switched;
    setTimeout(() => {
      if (switched === shown) switched = null;
    }, 1600);
    void focusField();
  }

  // The toast after ⌘Enter goes by itself after 8 s (the snackbar's time for a done action with a button).
  $effect(() => {
    const shown = made;
    if (!shown) return;
    const timer = setTimeout(() => {
      if (made === shown) made = null;
    }, 8000);
    return () => clearTimeout(timer);
  });

  // Before the composer: ⌘Enter marks the send as "stay"; ⌘↑ / ⌘↓ and ⌘1…⌘9 change the room (the Inbox's).
  function keys(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey) {
      const action = launcherKey(event, mac);
      stay = action?.kind === "stay";
      return;
    }
    const action = launcherKey(event, mac);
    if (!action || action.kind === "stay" || fixed) return;
    if (action.kind === "cycle") {
      const next = cycleRoom(order, room, action.step);
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      pick(next, action.step === 1 ? `${mod}↓` : `${mod}↑`);
      return;
    }
    const slot = groups.recent[action.index];
    if (!slot) return;
    event.preventDefault();
    event.stopPropagation();
    pick(slot.id, `${mod}${action.index + 1}`);
  }
</script>

{#snippet roomMark(
  one: RoomSummary | null,
  title: string,
  size: "2xs" | "xs",
)}<Avatar
    subject={{
      kind: "room",
      title,
      picture: one ? roomIcon(one) : undefined,
    }}
    {size}
  />{/snippet}

{#snippet hint(keys: string, label: string)}<span
    class="flex items-center gap-1.5 whitespace-nowrap"
    ><kbd class={KBD_CLASS}>{keys}</kbd>{label}</span
  >{/snippet}

{#snippet picker()}<Popover bind:open={picking}>
    <PopoverTrigger>
      {#snippet child({ props })}<button
          {...props}
          type="button"
          data-new-thread-room={room}
          aria-label={t("Trocar a sala da thread")}
          class={cn(
            "flex h-8 max-w-56 min-w-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background py-0 pr-2 pl-1.5 font-sans text-sm font-medium text-foreground shadow-xs transition-shadow hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
            picking && "ring-2 ring-ring",
            switched && "ring-2 ring-brand-purple",
          )}
          >{@render roomMark(picked, roomTitle, "2xs")}<span class="truncate"
            >{roomTitle}</span
          ><Icon
            icon="chevron-down"
            size={14}
            class="shrink-0 text-muted-foreground"
          /></button
        >{/snippet}
    </PopoverTrigger>
    <PopoverContent
      align="end"
      sideOffset={6}
      data-new-thread-rooms
      class="w-90 max-w-[calc(100vw-16px)] p-0 font-sans"
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        void focusField();
      }}
    >
      <Command>
        <CommandInput
          size="sm"
          placeholder={t("Buscar sala…")}
          aria-label={t("Buscar sala…")}
        />
        <CommandList class="max-h-[min(420px,50dvh)]">
          <CommandEmpty>{t("Nenhuma sala com esse nome.")}</CommandEmpty>
          {#each [{ heading: t("Recentes"), list: groups.recent, digits: true }, { heading: t("Outras salas"), list: groups.others, digits: false }] as group (group.heading)}{#if group.list.length}<CommandGroup
                heading={group.heading}
              >
                {#each group.list as one, index (one.id)}<CommandItem
                    size="lg"
                    value={`${one.title ?? ""} ${one.id}`}
                    data-new-thread-room-option={one.id}
                    onSelect={() => pick(one.id, "")}
                    >{@render roomMark(one, one.title ?? "", "xs")}<span
                      class="min-w-0 flex-1 truncate">{one.title}</span
                    >{#if one.id === initial}<span
                        class="text-xs text-muted-foreground">{t("atual")}</span
                      >{/if}{#if one.id === room}<Icon
                        icon="check"
                        size={14}
                      />{/if}{#if group.digits && index < RECENT_SLOTS}<CommandShortcut
                        >{mod}{index + 1}</CommandShortcut
                      >{/if}</CommandItem
                  >{/each}
              </CommandGroup>{/if}{/each}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>{/snippet}

{#snippet body()}
  <div
    class="flex min-h-9 min-w-0 items-center gap-2 px-2 pb-1 font-sans text-sm text-muted-foreground"
  >
    {#if fixed}<span
        class="flex min-w-0 items-center gap-2 font-medium text-foreground"
        data-new-thread-fixed={fixed.room}
        ><span class="shrink-0">{t("Nova thread em")}</span>{@render roomMark(
          rooms.find((one) => one.id === fixed.room) ?? null,
          fixed.title,
          "2xs",
        )}<span class="truncate">{fixed.title}</span></span
      >{:else}<span class="shrink-0 font-medium text-foreground"
        >{t("Nova thread")}</span
      >{#if !phone}<kbd class={KBD_CLASS}>{shortcut}</kbd>{/if}<span
        class="flex-1"
      ></span>{#if switched}<span
          role="status"
          data-new-thread-switched
          class="hidden items-center gap-1.5 rounded-full bg-brand-purple/15 px-2 py-0.5 text-xs font-medium text-brand-purple-text md:flex"
          ><Icon icon="check" size={12} />{t("Agora em {room}", {
            room: roomTitle,
          })}{#if switched.key}<kbd class={KBD_CLASS}>{switched.key}</kbd
            >{/if}</span
        >{/if}<span class="shrink-0">{t("em")}</span>{@render picker()}{/if}
  </div>
  <!-- The room's composer, bound to the picked room: a new room mounts it again (its draft is that room's). -->
  <div
    bind:this={host}
    data-new-thread-composer={bound?.room.id}
    class="min-h-14"
    onkeydowncapture={keys}
    onpointerdowncapture={() => (stay = false)}
  >
    {#if bound && bridge && request}{#key bound.room.id}<ComposerForm
          room={bound.room}
          thread={LAUNCHER_THREAD}
          vb={bridge}
          drafts={launcherDrafts}
          {request}
          upload={upload(bound.room.id)}
          navigate={() => {}}
          agents={bound.agents}
          agentsByFull={bound.agentsByFull}
          rooms={mentionRooms(me.books)}
          colleagues={mentionColleagues(me)}
          placeholder={t("Escreva a primeira mensagem…")}
          suggestions={phone || !roomAbove ? "below" : "panel"}
        />{/key}{:else if loading}<div
        class="flex h-14 items-center justify-center text-muted-foreground"
      >
        <Spinner size="xs" />
      </div>{:else if unreadable}<p
        role="alert"
        class="m-0 flex h-14 items-center px-3 text-sm text-destructive-text"
      >
        {t("Não deu para abrir a sala.")}
      </p>{/if}
  </div>
  {#if failed}<p
      role="alert"
      class="m-0 px-3 pb-1 text-xs text-destructive-text"
    >
      {t("Não deu para criar a thread.")}
    </p>{/if}
  {#if !phone}<div
      data-new-thread-hints
      class="flex min-w-0 items-center gap-4 overflow-hidden px-2 pt-0.5 pb-0.5 font-sans text-xs text-muted-foreground"
    >
      {@render hint("↵", t("criar e abrir"))}
      {@render hint(`${mod}↵`, t("criar e ficar aqui"))}
      <!-- ⌘1…⌘9 are on the picker's rows: the row has no room for a fifth hint with Ctrl+. -->
      {#if !fixed}{@render hint(`${mod}↑↓`, t("trocar sala"))}{/if}
      <span class="flex-1"></span>
      {@render hint("esc", t("fecha e guarda"))}
    </div>{/if}
{/snippet}

{#if phone}
  <Drawer
    {open}
    onOpenChange={(next) => {
      if (!next) close();
    }}
  >
    <DrawerContent
      side="bottom"
      closeLabel={t("Fechar")}
      data-new-thread-launcher="drawer"
      class="gap-0 px-1 pt-1 font-sans"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        void focusField();
      }}
    >
      <SheetTitle class="sr-only">{t("Nova thread")}</SheetTitle>
      {@render body()}
    </DrawerContent>
  </Drawer>
{:else}
  <Dialog
    {open}
    onOpenChange={(next) => {
      if (!next) close();
    }}
  >
    <DialogContent
      data-new-thread-launcher="dialog"
      closeLabel={t("Fechar")}
      closeButtonClassName="hidden"
      class="gap-0 p-2 md:max-w-[720px]"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        void focusField();
      }}
    >
      <DialogTitle class="sr-only">{t("Nova thread")}</DialogTitle>
      {@render body()}
    </DialogContent>
  </Dialog>
{/if}

{#if made}<Snackbar
    data-new-thread-made
    icon="check"
    text={t("Thread criada em {room}", { room: made.title })}
    actionLabel={t("Abrir")}
    onaction={() => {
      made?.open();
      made = null;
    }}
    closeLabel={t("Fechar")}
    onclose={() => (made = null)}
    class="fixed bottom-24 left-1/2 z-50 -translate-x-1/2"
  />{/if}
