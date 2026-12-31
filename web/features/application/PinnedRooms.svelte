<script lang="ts">
  // The rooms you starred, pinned on the rail right under the Inbox's cube (Gui, 2026-12-15: "fixar salas no topo",
  // in place of the deco.chat app's three recent rooms). As many as you star, in the order you starred them; the
  // star on a room's header (FavoriteStar) or its menu adds and removes one. A computer only: the rail is not there
  // on a phone. The pointer resting on a tile (150 ms) opens a small list beside it with your threads of that room
  // only (not of every room), and a click goes straight to the thread. → on the focused tile opens it from the
  // keyboard, Esc closes it. Nothing moves under it.
  // The tiles are in a folder behind a star right after the cube (Gui, 2026-12-16, thread a189b013): a click on the
  // star opens or closes it, and the folder stays as you left it, per person on this browser (localStorage
  // "vb:pins-open:<email>"; open when never set). Closed: only the star.
  import { untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import RailButton from "../app-navigation/RailButton.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import RailRoom from "../app-navigation/RailRoom.svelte";
  import { favoriteRooms, personVersion, roomIcon } from "../home/model";
  import { roomRow } from "../../../shared/state/select";
  import type { BrowserApplicationServices } from "./browser";
  import ThreadInbox from "./ThreadInbox.svelte";
  import { inboxThreadRows } from "./threadInbox";
  import { createPinnedThreads } from "./pinnedThreads";
  import { railNames } from "../app-navigation/railNames";
  let {
    services,
    ago,
    inInbox = false,
  }: {
    services: BrowserApplicationServices;
    ago: (ts: number) => string;
    /** The Inbox is the open place, a thread beside its list (AppNavigation). */
    inInbox?: boolean;
  } = $props();
  const pinned = untrack(() => createPinnedThreads(services)),
    list = pinned.state,
    personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  // The rail with names (railNames.ts): the block is the rail's width, the star's row says "Salas fixadas" and each
  // room's row its name.
  const named = $derived($railNames);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const rooms = $derived(favoriteRooms(personal.current.me?.books ?? []));
  const pinsKey = $derived(`vb:pins-open:${personal.current.me?.email ?? ""}`);
  let folderOpen = $state(true);
  $effect(() => {
    const key = pinsKey;
    untrack(() => {
      try {
        folderOpen = localStorage.getItem(key) !== "0";
      } catch {
        folderOpen = true;
      }
    });
  });
  function toggleFolder() {
    folderOpen = !folderOpen;
    open = null;
    // Opening it reads the hover lists ahead (?via=folder counts it: pinned_folder_opened).
    if (folderOpen) void pinned.read(false, "folder");
    try {
      localStorage.setItem(pinsKey, folderOpen ? "1" : "0");
    } catch {
      /* Disabled storage: the folder stays as it is for this page. */
    }
  }
  /** The room whose list is open. */
  let open = $state<string | null>(null),
    keyboard = $state(false),
    clickedAt = -Infinity;
  const here = $derived(
    $application.route.kind === "room" ? $application.route.target : null,
  );
  const selected = $derived(
    here ? `${here.roomId}/${here.thread || "main"}` : null,
  );
  // The room's threads that the last read listed, as every list of threads draws them (one thread map).
  const rowsOf = (id: string) =>
    inboxThreadRows(
      facts.current,
      { room: id },
      $list.keys,
      personal.current.me?.notification_level,
    );
  function show(id: string, next: boolean) {
    // A click on the tile opened the room: no list over it. The page draws the room under a still pointer, which the
    // browser reports as a new pointerenter, so it is a time, not "until the pointer leaves".
    if (next && !keyboard && Date.now() - clickedAt < 1000) return;
    if (!next) {
      if (open === id) open = null;
      return;
    }
    if (open === id) return;
    open = id;
    void pinned.read();
  }
  function leave(target: Parameters<typeof services.actions.navigate>[0]) {
    keyboard = false;
    open = null;
    services.actions.navigate(target);
  }
</script>

<!-- ponytail: no scroll of its own (it would clip the tiles' edge marks); the rail's list under it scrolls. Many stars
  push that list down. -->
{#if rooms.length}<div
    data-pinned-folder
    data-open={folderOpen || undefined}
    class={cn(
      "flex shrink-0 flex-col rounded-[1.0625rem] transition-colors duration-200 ease-out max-md:hidden motion-reduce:transition-none",
      named ? "w-full items-stretch" : "w-12 items-center",
      folderOpen ? "bg-sidebar-accent py-1.5" : "bg-transparent",
    )}
  >
    <RailButton
      label={t("Salas fixadas")}
      current={!inInbox &&
        !folderOpen &&
        rooms.some((room) => room.id === here?.roomId)}
      aria-expanded={folderOpen}
      data-pinned-star
      name={named ? t("Salas fixadas") : undefined}
      muted
      onclick={toggleFolder}
      ><Icon
        icon="star-01"
        fill={folderOpen ? "currentColor" : "none"}
        class="size-5"
      /></RailButton
    >
    {#if folderOpen}<div
        data-pinned-rooms
        role="list"
        aria-label={t("Salas fixadas")}
        class={cn(
          "mt-1.5 flex flex-col gap-1.5",
          named ? "items-stretch" : "items-center",
        )}
      >
        {#each rooms as room (room.id)}<div
            role="listitem"
            data-pinned-room={room.id}
          >
            <Popover
              bind:open={() => open === room.id, (next) => show(room.id, next)}
              ><PopoverTrigger openOnHover openDelay={150} closeDelay={150}>
                {#snippet child({ props })}<div
                    {...props}
                    aria-keyshortcuts="ArrowRight"
                    onclick={() => {
                      // The tile's own click (its link opens the room), never the list's toggle.
                      clickedAt = Date.now();
                      open = null;
                    }}
                    onkeydown={(event: KeyboardEvent) => {
                      if (event.key !== "ArrowRight") return;
                      event.preventDefault();
                      keyboard = true;
                      show(room.id, true);
                    }}
                  >
                    <RailRoom
                      {room}
                      {lang}
                      tip={false}
                      {named}
                      onBlock
                      now={personal.current.now}
                      selected={!inInbox && here?.roomId === room.id}
                      news={roomRow(facts.current, room.id)?.news ?? null}
                      waiting={roomRow(facts.current, room.id)?.red ?? 0}
                      onnavigate={services.navigation.callbacks.navigate}
                      onmenu={services.navigation.openMenu}
                    />
                  </div>{/snippet}
              </PopoverTrigger><PopoverContent
                side="right"
                align="start"
                sideOffset={8}
                collisionPadding={8}
                aria-label={t("Suas threads em {room}", {
                  room: room.title ?? "deco.chat",
                })}
                data-pinned-room-threads={room.id}
                class="flex max-h-(--bits-popover-content-available-height) w-80 flex-col p-0"
                onOpenAutoFocus={(event) => {
                  // A hover never takes the focus from where you type; → does.
                  if (!keyboard) event.preventDefault();
                }}
                onCloseAutoFocus={(event) => {
                  if (!keyboard) event.preventDefault();
                  keyboard = false;
                }}
                >{@const rows = rowsOf(room.id)}
                <h2
                  class="m-0 truncate px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground"
                >
                  {room.title ?? "deco.chat"}
                </h2>
                <div
                  class="max-h-128 min-h-0 overflow-y-auto overscroll-contain"
                >
                  {#if $list.phase === "error" && !rows.length}<div class="p-2">
                      <ErrorState
                        title={t("Não deu para carregar suas threads.")}
                        compact
                        onretry={() => void pinned.read(true)}
                        retryLabel={t("Tentar de novo")}
                      />
                    </div>{:else}<ThreadInbox
                      {rows}
                      me={personal.current.me?.email ?? ""}
                      loading={!rows.length &&
                        ($list.phase === "loading" || $list.phase === "idle")}
                      {selected}
                      {t}
                      {ago}
                      {lang}
                      name={(email) => email.split("@")[0] ?? email}
                      avatarVersion={(email) =>
                        personVersion(personal.current.me ?? null, email)}
                      roomIcon={() => roomIcon(room) || null}
                      onopen={(row) =>
                        leave({
                          roomId: row.item.book_id,
                          thread: row.item.thread,
                        })}
                      empty={t("Nenhuma thread sua nesta sala.")}
                    />{/if}
                </div>
                <div class="border-t border-border p-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    class="w-full justify-start"
                    onclick={() => leave({ roomId: room.id })}
                    >{t("Abrir sala")}</Button
                  >
                </div></PopoverContent
              ></Popover
            >
          </div>{/each}
      </div>{/if}
  </div>{/if}
