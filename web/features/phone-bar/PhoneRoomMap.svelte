<script module lang="ts">
  const SCROLLER =
      "gap-4 overflow-y-auto px-3 pb-3 font-sans text-sm text-foreground",
    // More of it is under the foot: it fades there, so the cut does not look like the end.
    SCROLLER_MORE = `${SCROLLER} mask-b-from-[calc(100%-4rem)] mask-b-to-100%`;
</script>

<script lang="ts">
  import { get } from "svelte/store";
  import { untrack, type Snippet } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import { recordSettingsUsage } from "../account/api";
  import { localTimes } from "../chat/time";
  import { searchPlaceholder } from "../chat/roomSearch";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import type { DocumentPane } from "../documents/types";
  import { conversationEntries, roomIcon, rowTitle } from "../home/model";
  import VibeCube from "../home/VibeCube.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { RoomLayoutController } from "../room-layout/types";
  import { isGroupBook } from "../room-scope/groupBook";
  import { dmPeer, roomAvatarVersion } from "../room-scope/model";
  import { launcherTint, type SidePanelItem } from "../room-shell/sidePanel";
  import EpicStatusChoices from "../room-sidebar/EpicStatusChoices.svelte";
  import { epicStatus, epicStatusLook } from "../room-sidebar/model";
  import {
    canRenameThread,
    copyThreadLink,
    killThread,
    renameThread,
    type NoticeAction,
  } from "../room-sidebar/threadActions";
  import ThreadRenameDialog from "../room-sidebar/ThreadRenameDialog.svelte";
  import type { ThreadHeaderProps } from "../room-sidebar/types";
  import StateBadge from "../waits/StateBadge.svelte";
  import { CHANNEL_NAME, isChatChannelId } from "../../../shared/dm";
  import { badge, roomRows } from "../../../shared/state/select";
  import { canKillThread } from "../../../shared/threadKill";
  import { focusButton, focusLost } from "./rowFocus";
  import { PILL_GROW } from "./look";
  import { BAR_GUARD_MS, mapPlaces, type MapPlace } from "./model";

  /**
   * The map of a room, from the phone's bottom bar: only places to go, with the one you are in marked. What you do to the
   * thread or the room (its status, link, name, calls, deleting it) is one level in, behind ⋯; over an open thread, behind
   * the thread's own row, which comes first. Each level is a layer of the room's history (layers.ts), so the system's Back
   * closes it. The search is here only over a list or a pane: a conversation has it at the top.
   */
  let {
    presentation,
    header,
    layout,
    current,
    back,
    panes,
    here,
    solo,
    roomTitle,
    threadName,
    tasks,
    subtitle,
    onPane,
    onagents,
    onstartcall,
    onstartcallplain,
  }: {
    presentation: ApplicationRoomPresentation;
    header: ThreadHeaderProps;
    layout: RoomLayoutController;
    current(): boolean;
    back(expectedThread: string): void;
    panes: readonly SidePanelItem[];
    here: MapPlace["id"];
    solo: boolean;
    roomTitle: string;
    /** The open thread's title; null in the room's own conversation. */
    threadName: string | null;
    /** How many of its tasks are done. */
    tasks: string;
    subtitle: string;
    onPane(pane: DocumentPane): void;
    /** Your agents in this room. */
    onagents?: () => void;
    /** As the top bar's ⋮ (RoomHeader): only while the room has no call. */
    onstartcall?: () => void;
    onstartcallplain?: () => void;
  } = $props();
  /** The other rooms in the row, the newest first. */
  const ROOMS = 12;
  const services = untrack(() => presentation.services),
    personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts),
    layer = untrack(() => layout.layer);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const t = (text: string, vars?: Record<string, string | number>) =>
    services.t(text, vars);
  const room = $derived(header.room);
  const group = $derived(!room.book.dm && isGroupBook(room.book));
  const conversation = $derived(!!room.book.dm || group);
  const peer = $derived(dmPeer(room));
  const open = $derived($layer === "map" || $layer === "actions");
  // The level stays drawn while the drawer slides shut.
  let level = $state<"map" | "actions">("map");
  $effect.pre(() => {
    if ($layer === "map" || $layer === "actions") level = $layer;
  });
  // Some of it is under the foot: a small phone, or large text.
  let more = $state.raw(false);
  /** The end of what is in the drawer: while it is out of the scroller, there is more. */
  function atEnd(node: HTMLElement) {
    const observer = new IntersectionObserver(
      ([entry]) => (more = !entry!.isIntersecting),
      { root: node.parentElement!.parentElement },
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
  const places = $derived(
    mapPlaces({
      panes,
      threads: !conversation && !solo && !isChatChannelId(room.id),
      chat: conversation || solo ? t("Conversa") : t("Chat da sala"),
      thread: header.thread,
      here,
      en: lang === "en",
    }),
  );
  const epic = $derived(room.epics.find((item) => item.id === header.thread));
  const renamable = $derived(!!epic && canRenameThread(room, header.thread));
  const killable = $derived(!!epic && canKillThread(epic, room.me));
  /** Over the open thread itself, its row goes to what you do to it. */
  const inThread = $derived(here === "chat" && threadName !== null);
  const threadLine = $derived(
    [epic ? t(epicStatusLook(epicStatus(epic)).label) : "", tasks]
      .filter(Boolean)
      .join(" · "),
  );
  function openActions() {
    recordSettingsUsage({ section: "phone_bar", kind: "actions" });
    layout.openLayer("actions");
  }

  // A second tap of the finger that opened a level is not a press on what came up under it.
  let quietUntil = 0;
  $effect.pre(() => {
    if ($layer === "map" || $layer === "actions")
      quietUntil = performance.now() + BAR_GUARD_MS;
  });
  function guard(event: MouseEvent) {
    if (event.detail === 0 || performance.now() >= quietUntil) return;
    event.preventDefault();
    event.stopPropagation();
  }
  /** Closes the map, then goes. */
  const go = (run: () => void) => () => {
    if (current()) layout.closeLayer(run);
  };
  /** The room's own page is its threads list (`?threads=1`): a pane over it closes to it. */
  const overThreads = () => {
    const { route } = get(services.state);
    return (
      header.thread === "main" &&
      route.kind === "room" &&
      !!route.target.threads
    );
  };
  function leave(run: () => void) {
    // A pane's own entry closes first, so Back comes to the conversation.
    if (layout.read().sheet === "doc") {
      layout.closeSheet();
      if (layout.deferNavigation(run)) return;
    }
    run();
  }
  function visit(place: MapPlace["id"]) {
    if (place === "threads") {
      if (here === "threads") return;
      if (here !== "chat" && overThreads()) layout.closeSheet();
      else header.onopenside();
    } else if (place === "chat") {
      if (header.thread !== "main")
        leave(() =>
          services.actions.navigate({ roomId: room.id, thread: "main" }),
        );
      else if (overThreads()) header.onopenside(false);
      else if (here !== "chat") layout.closeSheet();
    } else if (place !== here) {
      if (place === "doc") docDecisionsOpen.set(false);
      onPane(place);
    }
  }
  const say = (text: string, action?: NoticeAction) =>
    header.vb.notice?.(text, action);

  let renameOpen = $state(false),
    renaming = $state({ id: "", title: "" });
  function rename() {
    if (!epic || !renamable) return;
    renaming = {
      id: epic.id,
      title: localTimes(header.owner.drawn(epic).title),
    };
    renameOpen = true;
  }
  $effect(() => {
    if (!renamable || header.thread !== renaming.id) renameOpen = false;
  });
  function kill() {
    if (!epic || !killable) return;
    const { id } = epic;
    void killThread(header.owner, epic, "header", say, header.vb.t, () =>
      back(id),
    );
  }

  const conversations = $derived(conversationEntries(personal.current.me));
  const rooms = $derived(
    open
      ? roomRows(facts.current, "all")
          .filter((row) => row.room.id !== room.id)
          .slice(0, ROOMS)
      : [],
  );
  const inboxCount = $derived(badge(facts.current, "threads"));
  const faces = $derived(
    room.members
      .filter((email) => email !== room.me)
      .map((email) => ({
        email,
        version: roomAvatarVersion(room, personal.current.me, email),
      })),
  );
</script>

{#snippet mark()}<Icon
    icon="check"
    size={16}
    class="size-4 shrink-0 text-foreground"
  /><span class="sr-only">{t("Você está aqui")}</span>{/snippet}
{#snippet action(
  id: string,
  label: string,
  icon: IconName,
  run: () => void,
  danger = false,
)}<Button
    variant="ghost"
    data-phone-map-action={id}
    class={cn(
      "h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal",
      danger && "text-destructive-text hover:text-destructive-text",
    )}
    onclick={run}><Icon {icon} size={20} class="size-5" />{label}</Button
  >{/snippet}
{#snippet label(text: string)}<p
    class="m-0 px-1 text-xs font-medium text-muted-foreground"
  >
    {text}
  </p>{/snippet}

<Drawer
  {open}
  onOpenChange={(next) => {
    if (!next && open) layout.closeLayer();
  }}
  ><DrawerContent
    side="bottom"
    grow={PILL_GROW}
    closeLabel={t("Fechar")}
    data-phone-map={level}
    onCloseAutoFocus={(event) => {
      // The name that opened it can be gone: a pane has its own, in the bar.
      const inMap = document.activeElement?.closest("[data-phone-map]");
      if (!current() || !(inMap || focusLost())) return;
      event.preventDefault();
      focusButton("[data-phone-bar-place]");
    }}
    class={more ? SCROLLER_MORE : SCROLLER}
  >
    <div class="contents" onclickcapture={guard}>
      {#if level === "map"}
        {#if inThread}<div class="flex flex-col gap-1.5">
            {@render label(t("Esta thread"))}<Button
              variant="ghost"
              data-phone-map-place="thread"
              data-phone-map-more
              aria-label={[threadName, threadLine, t("Ações da thread")]
                .filter(Boolean)
                .join(". ")}
              class="h-auto min-h-14 w-full justify-start gap-3 rounded-xl bg-muted px-3 py-2 text-left whitespace-normal"
              onclick={openActions}
              ><Icon
                icon="message-circle-01"
                size={20}
                class="size-5 text-muted-foreground"
              /><span class="flex min-w-0 flex-1 flex-col"
                ><span class="line-clamp-2 break-words">{threadName}</span
                >{#if threadLine}<span
                    class="truncate text-xs leading-4 font-normal text-muted-foreground"
                    >{threadLine}</span
                  >{/if}</span
              ><Icon
                icon="chevron-right"
                size={20}
                class="size-5 shrink-0 text-muted-foreground"
              /></Button
            >
          </div>{/if}
        <div class="flex min-w-0 items-center gap-3">
          {#if group}<Avatar
              subject={{ kind: "group", people: faces, label: roomTitle }}
              size="sm"
              surface="background"
            />{:else if solo}<RoomAvatar
              title={CHANNEL_NAME}
              icon={null}
              person={{ email: "ai" }}
              {lang}
              surface="background"
            />{:else}<RoomAvatar
              title={room.book.title}
              icon={header.roomIcon}
              person={peer
                ? {
                    email: peer,
                    version: roomAvatarVersion(room, personal.current.me, peer),
                  }
                : null}
              {lang}
              surface="background"
            />{/if}
          <div class="min-w-0 flex-1">
            <SheetTitle
              class="flex min-w-0 items-center gap-1 text-base leading-5 font-semibold"
              ><span class="line-clamp-2 min-w-0 break-words">{roomTitle}</span
              >{#if room.book.private}<Icon
                  icon="lock-01"
                  size={14}
                  role="img"
                  aria-hidden="false"
                  aria-label={t("Sala privada")}
                  class="size-3.5 shrink-0 text-muted-foreground"
                />{/if}</SheetTitle
            >{#if subtitle}<p
                class="m-0 truncate text-xs leading-4 text-muted-foreground"
              >
                {subtitle}
              </p>{/if}
          </div>
          {#if !inThread}<IconButton
              label={t(epic ? "Ações da thread" : "Ações da sala")}
              size="icon"
              data-phone-map-more
              class="size-11 shrink-0 rounded-full"
              onclick={openActions}
              ><Icon icon="dots-horizontal" size={20} /></IconButton
            >{/if}
        </div>
        {#if threadName !== null && !inThread}<div
            class="flex flex-col gap-1.5"
          >
            {@render label(t("Esta thread"))}<Button
              variant="ghost"
              data-phone-map-place="thread"
              class="h-auto min-h-12 w-full justify-start gap-3 rounded-xl bg-muted px-3 py-2 text-left whitespace-normal"
              onclick={go(() => {
                if (layout.read().sheet) layout.closeSheet();
              })}
              ><Icon
                icon="message-circle-01"
                size={20}
                class="size-5 text-muted-foreground"
              /><span class="line-clamp-2 min-w-0 flex-1 break-words"
                >{threadName}</span
              ></Button
            >
          </div>{/if}
        <div class="flex flex-col gap-2">
          {#if threadName !== null && !inThread}{@render label(
              solo ? CHANNEL_NAME : t("Nesta sala"),
            )}{/if}
          <div
            class="grid grid-cols-[repeat(auto-fit,minmax(7.75rem,1fr))] gap-2"
          >
            {#each places.main as place (place.id)}<Button
                variant="ghost"
                data-phone-map-place={place.id}
                aria-current={place.current ? "page" : undefined}
                class="relative h-auto min-h-16 min-w-0 justify-start gap-[clamp(0.375rem,5vw-0.625rem,0.5rem)] rounded-xl bg-muted has-[>svg]:px-[clamp(0.375rem,10vw-1.625rem,0.625rem)] py-3 text-left text-[clamp(0.875rem,4.2vw,1rem)] whitespace-normal aria-[current=page]:bg-accent"
                onclick={go(() => visit(place.id))}
                ><Icon icon={place.icon} size={22} class="size-5.5" /><span
                  class="min-w-0 flex-1 break-words">{place.label}</span
                >{#if place.current}<!-- In the corner: "Chat da sala" has the line. --><span
                    class="absolute top-1 right-1.5 [&>svg]:size-3.5"
                    >{@render mark()}</span
                  >{:else if place.count}<span
                    class="text-xs font-normal text-muted-foreground tabular-nums"
                    >{place.count}</span
                  >{/if}</Button
              >{/each}
          </div>
          <!-- The icons are under the icons of the tiles, and five places have two rows from 360 px. -->
          <div class="-mx-1 flex flex-wrap">
            {#each places.rest as place (place.id)}<Button
                variant="ghost"
                data-phone-map-place={place.id}
                aria-current={place.current ? "page" : undefined}
                class="h-11 max-w-full min-w-0 gap-1.5 rounded-full px-2 font-normal aria-[current=page]:bg-accent"
                onclick={go(() => visit(place.id))}
                ><span
                  class={[
                    "flex size-6 shrink-0 items-center justify-center rounded-md",
                    place.id === "threads" || place.id === "chat"
                      ? ""
                      : launcherTint(place.id),
                  ]}><Icon icon={place.icon} size={14} class="size-3.5" /></span
                ><span class="min-w-0 truncate">{place.label}</span
                >{#if place.current}{@render mark()}{:else if place.count}<span
                    class="text-xs text-muted-foreground tabular-nums"
                    >{place.count}</span
                  >{/if}</Button
              >{/each}{#if onagents}<Button
                variant="ghost"
                data-phone-map-agents
                class="h-11 max-w-full min-w-0 gap-1.5 rounded-full px-2 font-normal"
                onclick={go(onagents)}
                ><span
                  class="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
                  ><Icon icon="cpu-chip-01" size={14} class="size-3.5" /></span
                ><span class="min-w-0 truncate">{t("Seus agents")}</span
                ></Button
              >{/if}
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          {@render label(t("Ir para"))}
          <div
            data-phone-map-rooms
            class="-mx-3 flex gap-1 overflow-x-auto overscroll-x-contain px-3 pt-1.5 pb-1 [scrollbar-width:none]"
          >
            {#snippet face(
              id: string,
              name: string,
              count: number,
              run: () => void,
              picture: Snippet,
            )}<Button
                variant="ghost"
                data-phone-map-room={id}
                class="h-auto w-18 shrink-0 flex-col justify-start gap-1 rounded-xl px-1 py-1.5 text-xs font-normal"
                onclick={go(run)}
                ><span class="relative flex size-10 items-center justify-center"
                  >{@render picture()}{#if count}<span
                      class="absolute -top-1.5 -right-2 flex"
                      ><StateBadge
                        input={{ count }}
                        {t}
                        size="tray"
                        surface="background"
                        tooltip={false}
                      /></span
                    >{/if}</span
                ><span class="w-full truncate text-center">{name}</span></Button
              >{/snippet}
            {#snippet cube()}<VibeCube size="sm" />{/snippet}
            {@render face(
              "inbox",
              t("Inbox"),
              inboxCount,
              () => leave(() => presentation.oninbox?.()),
              cube,
            )}
            {#each rooms as row (row.room.id)}{@const entry = conversations.get(
                row.room.id,
              )}{@const name = rowTitle(
                row.room,
                entry,
                lang,
              )}{#snippet picture()}{#if entry && "group" in entry}<Avatar
                    subject={{
                      kind: "group",
                      people: entry.group.others,
                      label: name,
                    }}
                    size="base"
                    surface="background"
                  />{:else}<RoomAvatar
                    size="base"
                    title={name}
                    icon={roomIcon(row.room)}
                    person={entry && "dm" in entry ? entry.dm : null}
                    {lang}
                    surface="background"
                  />{/if}{/snippet}{@render face(
                row.room.id,
                name,
                row.red,
                () =>
                  leave(() =>
                    services.actions.navigate({ roomId: row.room.id }),
                  ),
                picture,
              )}{/each}
          </div>
        </div>
        {#if here !== "chat"}<Button
            variant="ghost"
            data-phone-map-search
            class="h-12 w-full justify-start gap-3 rounded-full bg-muted px-4 text-base font-normal text-muted-foreground"
            onclick={go(() => {
              recordSettingsUsage({ section: "phone_bar", kind: "search" });
              if (here !== "search") onPane("search");
            })}
            ><Icon icon="search-md" size={20} class="size-5" /><span
              class="min-w-0 truncate">{searchPlaceholder(room.book, t)}</span
            ></Button
          >{/if}
      {:else}
        <div class="flex min-w-0 items-center gap-2">
          <IconButton
            label={t("Voltar")}
            size="icon"
            data-phone-map-back
            class="-ml-2 size-11 shrink-0 rounded-full"
            onclick={() => layout.layerBack()}
            ><Icon icon="arrow-left" size={20} /></IconButton
          ><SheetTitle
            class="line-clamp-2 min-w-0 flex-1 text-base leading-5 font-semibold break-words"
            >{threadName ?? roomTitle}</SheetTitle
          >
        </div>
        {#if epic}<div class="flex flex-col gap-1">
            {@render label(t("Status"))}
            <div role="radiogroup" aria-label={t("Status")}>
              <EpicStatusChoices
                {epic}
                owner={header.owner}
                t={header.vb.t}
                via="header"
                look="sheet"
                onpicked={() => layout.closeLayer()}
              />
            </div>
          </div>{/if}
        <div class="flex flex-col">
          {@render action(
            "link",
            t(
              header.thread === "main"
                ? "Copiar link da sala"
                : "Copiar link da thread",
            ),
            "link-01",
            () => {
              if (!current()) return;
              // In the press itself: a phone's clipboard refuses it after the map has closed.
              void copyThreadLink(room.id, header.thread, say, header.vb.t);
              layout.closeLayer();
            },
          )}
          {#if renamable}{@render action(
              "rename",
              t("Renomear thread"),
              "pencil-01",
              go(rename),
            )}{/if}
          {#if onstartcall}{@render action(
              "call",
              peer
                ? t("Ligar para {name}", {
                    name:
                      (room.names?.[peer] ?? peer.split("@")[0] ?? "").split(
                        " ",
                      )[0] ?? "",
                  })
                : t("Iniciar chamada"),
              "phone",
              () => {
                if (!current()) return;
                onstartcall();
                layout.closeLayer();
              },
            )}{/if}
          {#if onstartcall && onstartcallplain}{@render action(
              "call-plain",
              t("Call sem gravar"),
              "video-recorder-off",
              () => {
                if (!current()) return;
                onstartcallplain();
                layout.closeLayer();
              },
            )}{/if}
          {#if killable}{@render action(
              "kill",
              t("Deletar thread"),
              "trash-01",
              go(kill),
              true,
            )}{/if}
        </div>
      {/if}
      <span use:atEnd aria-hidden="true" class="-mt-4 h-0 shrink-0"></span>
    </div></DrawerContent
  ></Drawer
>
{#if renamable}<ThreadRenameDialog
    bind:open={renameOpen}
    title={renaming.title}
    {t}
    onsave={(title) => {
      if (current() && renaming.id === header.thread)
        void renameThread(
          header.owner,
          { id: renaming.id },
          title,
          say,
          header.vb.t,
        );
    }}
  />{/if}
