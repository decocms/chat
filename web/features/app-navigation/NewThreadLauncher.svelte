<script lang="ts">
  import { tick, untrack } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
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
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { cn } from "../../lib/studio/utils";
  import ChatField from "../composer/ChatField.svelte";
  import { roomIcon, type RoomSummary } from "../home/model";
  import type { MeResult } from "../../../shared/schemas";
  import { startThread, threadRooms } from "./newThread";
  import {
    cycleRoom,
    defaultRoom,
    draftKey,
    dropDraft,
    keepDraft,
    launcherKey,
    newThreadTarget,
    pickerGroups,
    readDraft,
    RECENT_SLOTS,
  } from "./newThreadLauncher";
  import { KBD_CLASS } from "./shortcut";

  /**
   * "Nova thread" (approved mock v2, Viktor, deco.chat b1e9be13fb69): a dialog in the upper middle of a computer's
   * screen, a bottom drawer on a phone (MOBILE_QUERY). Its composer is the room's own field (ChatField), so it types,
   * dictates and takes emoji as a room does. From the Inbox (its + menu, ⌥⌘N) the room is a picker at the header's
   * right: the room on screen or the one you opened last, then search, Recentes (⌘1…⌘9) and Outras salas; ⌘↑ / ⌘↓
   * step through the rooms without leaving the text. From a room's + the room is fixed and the header names it.
   * Enter makes the thread with the text as its first message (newThread.ts startThread) and opens it; ⌘Enter makes
   * it, closes, and keeps you where you are, with "Thread criada em X · Abrir". Esc closes and keeps the draft.
   */
  let {
    me,
    t,
    locale,
    phone,
    mac,
    shortcut,
    onScreen,
    start,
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
    /** From the Inbox: makes the thread in `room` over the content API; `open` opens it beside the Inbox's list. */
    start: (room: string, text: string, open: boolean) => Promise<string>;
    /** The toast's Abrir for a thread made from the Inbox. */
    openThread: (room: string, thread: string) => void;
  } = $props();

  const target = $derived($newThreadTarget);
  const fixed = $derived(target?.mode === "room" ? target : null);
  const rooms = $derived(threadRooms(me.books));
  const groups = $derived(pickerGroups(rooms));
  const order = $derived([...groups.recent, ...groups.others].map((r) => r.id));
  const mod = $derived(mac ? "⌘" : "Ctrl+");

  let text = $state(""),
    room = $state<string | null>(null),
    /** The room the launcher opened on: the picker marks it "atual". */
    initial = $state<string | null>(null),
    busy = $state(false),
    failed = $state(false),
    picking = $state(false),
    switched = $state<{ room: string; key: string } | null>(null),
    made = $state<{ title: string; open: () => void } | null>(null),
    textarea = $state<HTMLTextAreaElement | null>(null);
  let key = "inbox";

  const open = $derived(!!target);
  const picked = $derived(
    fixed ? null : (rooms.find((one) => one.id === room) ?? null),
  );
  const roomTitle = $derived(fixed ? fixed.title : (picked?.title ?? ""));

  // Opening: the draft of this launcher (Esc kept it), else an empty one on the room on screen.
  $effect(() => {
    const now = target;
    if (!now) return;
    untrack(() => {
      key = draftKey(now);
      const kept = readDraft(key);
      text = kept?.text ?? "";
      initial = now.mode === "room" ? now.room : defaultRoom(rooms, onScreen);
      room =
        now.mode === "room"
          ? now.room
          : kept?.room && rooms.some((one) => one.id === kept.room)
            ? kept.room
            : initial;
      failed = busy = picking = false;
      switched = null;
    });
  });

  function close() {
    keepDraft(key, { text, room });
    picking = false;
    newThreadTarget.set(null);
  }

  async function focusField() {
    await tick();
    const field = textarea;
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }

  function pick(id: string, how: string) {
    room = id;
    picking = false;
    switched = { room: id, key: how };
    const shown = switched;
    setTimeout(() => {
      if (switched === shown) switched = null;
    }, 1600);
    void focusField();
  }

  async function create(stay: boolean) {
    const body = text.trim();
    const now = target;
    if (!now || busy || !body) return;
    const where = now.mode === "room" ? now.room : room;
    if (!where) return;
    busy = true;
    failed = false;
    try {
      let thread: string;
      if (now.mode === "room") {
        thread = await startThread(now.run, body, t("Thread"));
        if (!stay) now.onopen(thread);
      } else thread = await start(where, body, !stay);
      dropDraft(key);
      text = "";
      const title = roomTitle;
      newThreadTarget.set(null);
      // TODO(#1549): use its Snackbar (web/lib/components/Snackbar.svelte) once it is on main.
      if (stay) {
        const onopen =
          now.mode === "room"
            ? () => now.onopen(thread)
            : () => openThread(where, thread);
        made = { title, open: onopen };
        const shown = made;
        setTimeout(() => {
          if (made === shown) made = null;
        }, 8000);
      }
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }

  function keys(event: KeyboardEvent) {
    const action = launcherKey(event, mac);
    if (!action) return false;
    if (action.kind === "stay") {
      event.preventDefault();
      void create(true);
      return true;
    }
    if (fixed) return false;
    if (action.kind === "cycle") {
      const next = cycleRoom(order, room, action.step);
      if (!next) return false;
      event.preventDefault();
      pick(next, action.step === 1 ? `${mod}↓` : `${mod}↑`);
      return true;
    }
    const slot = groups.recent[action.index];
    if (!slot) return false;
    event.preventDefault();
    pick(slot.id, `${mod}${action.index + 1}`);
    return true;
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
    class="flex min-h-9 min-w-0 items-center gap-2 px-2 pb-2 font-sans text-sm text-muted-foreground"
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
  <ChatField
    bind:textarea
    value={text}
    onedit={(value) => {
      text = value;
      failed = false;
    }}
    onsubmit={() => void create(false)}
    onkeydown={keys}
    {t}
    {locale}
    account={me.email}
    placeholder={t("Escreva a primeira mensagem…")}
    label={t("Primeira mensagem da thread")}
    disabled={busy}
    pending={busy}
    dock={phone}
  />
  {#if failed}<p role="alert" class="m-0 px-2 pt-2 text-xs text-destructive">
      {t("Não deu pra criar a thread.")}
    </p>{/if}
  {#if !phone}<div
      data-new-thread-hints
      class="flex min-w-0 items-center gap-4 overflow-hidden px-2 pt-2.5 pb-0.5 font-sans text-xs text-muted-foreground"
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
      class="gap-0 px-2 pt-1 font-sans"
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
      class="top-[18%] translate-y-0 gap-0 p-2 md:max-w-[720px]"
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

{#if made}<div
    role="status"
    data-new-thread-made
    class="fixed bottom-24 left-1/2 z-50 flex h-10 max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-xl bg-foreground py-1.5 pr-1.5 pl-3.5 font-sans text-sm text-background shadow-lg"
  >
    <Icon icon="check" size={16} class="shrink-0" /><span
      class="flex min-w-0 items-center gap-1.5 truncate"
      >{t("Thread criada em {room}", { room: made.title })}</span
    ><Button
      size="sm"
      variant="secondary"
      class="h-7"
      data-new-thread-made-open
      onclick={() => {
        made?.open();
        made = null;
      }}>{t("Abrir")}</Button
    ><IconButton
      label={t("Fechar")}
      size="icon-xs"
      class="text-background hover:bg-background/15 hover:text-background"
      onclick={() => (made = null)}><Icon icon="x" size={14} /></IconButton
    >
  </div>{/if}
