<script lang="ts" module>
  /** The pills of the smart Inbox's sidebar on a computer (version B, list-pills/model.ts InboxPill). */
  import type { InboxPill } from "../list-pills/model";
  export type SmartSidebarTab = InboxPill;
</script>

<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import {
    NO_SEARCH,
    searchActive,
    type SearchFilter,
  } from "../chat/roomSearch";
  import ListTopBar from "../list-pills/ListTopBar.svelte";
  import ListPills from "../list-pills/ListPills.svelte";
  import { INBOX_PILLS } from "../list-pills/model";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { threadsBarShortcut } from "../app-navigation/shortcut";
  /**
   * The home's sidebar on a computer with the smart Inbox, version B (Gimenes, deco.chat df22340d msgs 4726, 4745):
   * the top bar (ListTopBar: the search, always open, and the +), then one row of pills (ListPills): Pra você, DMs,
   * Não lidas, Esperando você and Abertas. Pra você is one flat list, newest first: the threads for you and your DMs
   * (InboxNav); Não lidas, Esperando você and Abertas filter it (list-pills/model.ts, in place of #1554's ⇅ menu). DMs
   * is the DM list (DmNav `flat`). The rail's cube is the Inbox (the smart Inbox's room), so the sidebar has no Inbox
   * row. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  let {
    mode,
    t,
    onpick,
    action,
    onclose,
    top,
    chats,
    dms,
    pinned,
    search,
    searchPeople,
    searchLabel = t("Buscar no Inbox"),
    counts,
  }: {
    /** "chat", the Inbox, pinned on top of every pill (ChatPinned; mock chat-inbox-v3, item 4). */
    pinned?: Snippet;
    mode: SmartSidebarTab;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** The + (NewMessage: the Inbox's menu), after the search, never squeezed. */
    action?: Snippet;
    /** ◫ after the +: closes the box, as a room's (Sidebar `onclosebar`; Pamela, deco.chat thread a2bc8406). */
    onclose?: () => void;
    /** A row above the lists (the welcome preview's "Boas-vindas", web/features/welcome). */
    top?: Snippet;
    /** Pra você and its filters: the threads you follow and your DMs (InboxNav, with the pill's filter). */
    chats: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
    /** The search's results, always passed on a computer (AppShell): the open DM, else the smart Inbox. */
    search?: Snippet<[SearchFilter]>;
    searchPeople?: Pick<
      ComponentProps<typeof ListTopBar>,
      "me" | "members" | "vb"
    >;
    /** What the search searches, for a screen reader: the Inbox's, or the open DM's ("Buscar na conversa"). */
    searchLabel?: string;
    /** The numbers of Não lidas and Esperando você (list-pills/model.ts listCounts over Pra você's rows). */
    counts?: { unread: number; waiting: number };
  } = $props();
  // Where the list comes in from when the pill changes: from the right going to a pill on the right, else the left.
  let enter = $state<"left" | "right" | null>(null);
  let shown: SmartSidebarTab | null = null;
  $effect.pre(() => {
    const next = mode;
    if (shown && shown !== next)
      enter =
        INBOX_PILLS.indexOf(next) > INBOX_PILLS.indexOf(shown)
          ? "right"
          : "left";
    shown = next;
  });
  let searchValue = $state(NO_SEARCH);
  $effect(() => {
    if (!search) searchValue = NO_SEARCH;
  });
  const searching = $derived(!!search && searchActive(searchValue));
  const pills = $derived([
    {
      id: "all" as const,
      label: t("Pra você"),
      tooltip: t("Threads e conversas para você, de todas as salas"),
    },
    {
      id: "dms" as const,
      label: t("DMs"),
      tooltip: t("Suas mensagens diretas e grupos"),
    },
    {
      id: "unread" as const,
      label: t("Não lidas"),
      tooltip: t("Só o que tem novidade para você"),
      count: counts?.unread,
    },
    {
      id: "waiting" as const,
      label: t("Esperando você"),
      tooltip: t("Pedem algo a você"),
      count: counts?.waiting,
    },
    {
      id: "open" as const,
      label: t("Abertas"),
      tooltip: t("Threads abertas, sem as DMs"),
    },
  ]);
</script>

{#snippet barActions()}{@render action?.()}{#if onclose}<IconButton
      label={`${t("Recolher threads")} (${threadsBarShortcut})`}
      tooltipSide="bottom"
      size="icon"
      data-threads-close
      onclick={onclose}><Icon icon="layout-left" /></IconButton
    >{/if}{/snippet}
<div data-home-sidebar={mode} class="flex min-h-0 flex-1 flex-col">
  <ListTopBar
    bind:value={searchValue}
    label={searchLabel}
    members={searchPeople?.members ?? []}
    me={searchPeople?.me ?? ""}
    vb={searchPeople?.vb ?? {
      t,
      name: (email) => email,
      avatarVersion: () => null,
    }}
    action={barActions}
  />
  {#if !searching}<ListPills
      {pills}
      active={mode}
      {onpick}
      label={t("Lista da barra lateral")}
      class="-mx-2 px-2 pt-2"
    />{/if}
  {#if top && !searching}{@render top()}{/if}
  {#if searching && search}<div
      data-smart-search-results
      class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3"
    >
      {@render search(searchValue)}
    </div>
  {:else}{#key mode}<div
        data-home-pane={mode === "dms" ? "dms" : "all"}
        data-active
        data-enter={enter ?? undefined}
        class={[
          "flex min-h-0 flex-1 flex-col pt-3",
          // The list comes in from the side of the pill you went to, fading in (Gimenes #12852). No motion with
          // prefers-reduced-motion, nor on the first draw.
          enter &&
            "animate-in duration-200 ease-out [--tw-enter-opacity:0] motion-reduce:animate-none",
          enter === "right" && "[--tw-enter-translate-x:0.75rem]",
          enter === "left" && "[--tw-enter-translate-x:-0.75rem]",
        ]}
      >
        {@render pinned?.()}{#if mode === "dms"}{@render dms()}{:else}{@render chats()}{/if}
      </div>{/key}{/if}
</div>
