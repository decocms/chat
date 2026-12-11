<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { get } from "svelte/store";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import HomeAsk from "../home/HomeAsk.svelte";
  import { personVersion, roomLabel, type RoomSummary } from "../home/model";
  import Requests from "../app-navigation/Requests.svelte";
  import { homeText } from "../home/copy";
  import TaskWorkspace from "./TaskWorkspace.svelte";
  import ThreadInbox from "./ThreadInbox.svelte";
  import { paneFocus } from "../room-layout/focus";
  import type { ComposerDrafts } from "../composer/drafts";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import {
    threadInboxRows,
    threadInboxUnread,
    type ThreadInboxRow,
  } from "./threadInbox";
  /**
   * The desktop Home (Gimenes, mock inbox-ux "Proposta"): on the left the ask
   * box (what you type goes to the right room and thread) over the Inbox, one
   * list of the threads that are for you in all your rooms (ThreadInbox: the
   * room sidebar's rows, with the room's name), open ones first, then the done
   * ones. On the right the thread you opened (TaskWorkspace), which reads it
   * as the room does: its red number goes here and in the room. Nothing opens
   * by itself (that would read a thread you did not pick). No action on a
   * row: no ✓, no dismiss. Your room invites and message requests stay on top
   * (Requests, Pamela 2026-12-09). Keys: j/k move, Enter / o open, Esc close.
   */
  let {
    owner,
    binding,
    services,
    drafts,
  }: {
    owner: ApplicationInbox;
    binding: InboxBinding;
    services: BrowserApplicationServices;
    drafts: ComposerDrafts;
  } = $props();
  const opening = untrack(() => binding),
    inbox = untrack(() => owner.state),
    personal = untrack(() => services.personal.state),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const summaries = $derived(
    new Map(($personal.me?.books ?? []).map((room) => [room.id, room])),
  );
  const rows = $derived(threadInboxRows($inbox.threads, $personal.me));
  const unread = $derived(threadInboxUnread(rows));
  const invites = $derived($personal.me?.invites ?? []),
    requests = $derived($personal.me?.requests ?? []);
  const loading = $derived(
    !rows.length && ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );
  const roomName = (book: string, room: string) =>
    roomLabel($personal.me, book, room, lang);

  // Relative time: "agora", "5 min", "2h", "3d", then the date.
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
  const ago = (ts: number) => {
    const minutes = Math.floor((now - ts) / 60_000);
    if (minutes < 1) return t("agora");
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
    if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / 60 / 24)}d`;
    return new Intl.DateTimeFormat(services.locale, {
      day: "numeric",
      month: "short",
    }).format(ts);
  };
  const nameOf = (email: string) => email.split("@")[0] ?? email;
  const current = () => owner.owns(opening);

  /** The thread open beside the list. */
  type Working = {
    key: string;
    book: string;
    thread: string;
    title: string;
    summary?: RoomSummary;
  };
  let working = $state.raw<Working | null>(null),
    cursor = $state<string | null>(null);
  function open(row: ThreadInboxRow) {
    if (!current()) return;
    cursor = row.key;
    working = {
      key: row.key,
      book: row.item.book_id,
      thread: row.item.thread,
      title: roomName(row.item.book_id, row.item.room),
      summary: summaries.get(row.item.book_id),
    };
  }
  /** What the ask box sent: its destination opens beside the list, you stay on the Home. */
  function work(target: { roomId: string; thread?: string }) {
    if (!current()) return;
    const summary = summaries.get(target.roomId);
    const thread = target.thread ?? "main";
    working = {
      key: `x:${target.roomId}:${thread}`,
      book: target.roomId,
      thread,
      title: roomName(target.roomId, summary?.title ?? ""),
      summary,
    };
  }
  function editable(target: EventTarget | null) {
    return (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        !!target.closest('[role="dialog"], [role="menu"]'))
    );
  }
  function keys(event: KeyboardEvent) {
    if (
      !current() ||
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      editable(event.target)
    )
      return;
    // Esc: out of the full-screen thing first, then the open thread closes.
    if (event.key === "Escape" && get(paneFocus)) {
      event.preventDefault();
      paneFocus.set(false);
      return;
    }
    if (event.key === "Escape" && working) {
      event.preventDefault();
      working = null;
      return;
    }
    const index = rows.findIndex((row) => row.key === cursor);
    const move = (to: number) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
      if (!next) return;
      event.preventDefault();
      cursor = next.key;
      document
        .querySelector<HTMLElement>(
          `[data-thread-inbox-row="${CSS.escape(next.key)}"]`,
        )
        ?.focus();
    };
    if (event.key === "j" || event.key === "ArrowDown") move(index + 1);
    else if (event.key === "k" || event.key === "ArrowUp") move(index - 1);
    else if ((event.key === "Enter" || event.key === "o") && rows[index]) {
      // A focused row takes its own Enter (a click).
      if (
        event.key === "Enter" &&
        event.target instanceof Element &&
        event.target.closest("button, a")
      )
        return;
      event.preventDefault();
      open(rows[index]!);
    }
  }
</script>

<svelte:window onkeydown={keys} />

<section
  data-home-desk
  aria-label={t("Caixa de entrada")}
  class="relative flex min-h-0 min-w-0 flex-1 flex-row bg-background font-sans text-foreground"
>
  <div
    data-home-list
    class="flex min-h-0 w-[420px] shrink-0 flex-col border-r border-border"
  >
    <!-- The ask box on top of the list, as high as the open thread's header. -->
    <header data-home-hero class="flex h-[92px] shrink-0 items-start px-4 pt-4">
      <div data-home-ask="inbox" class="w-full">
        <HomeAsk
          personal={services.personal}
          {lang}
          compact
          onnavigate={(target) => work(target)}
          onnew={(trigger) => services.navigation.openCreate(trigger)}
          onsearch={() => services.navigation.openSearch()}
        />
      </div>
    </header>
    <div
      data-home-inbox-head
      class="flex h-11 shrink-0 items-center gap-2 border-b border-border pr-2 pl-4"
    >
      <h2 class="m-0 text-sm font-medium">{t("Caixa de entrada")}</h2>
      {#if unread}<!-- Every notification number is red (Gimenes). --><span
          data-home-inbox-count
          class="min-w-5 rounded-full bg-destructive px-1.5 text-center text-[11px] leading-5 font-medium text-destructive-foreground tabular-nums"
          >{unread}</span
        >{/if}
      <IconButton
        data-home-inbox-search
        label={t("Buscar")}
        size="icon-sm"
        class="ml-auto text-muted-foreground"
        onclick={() => services.navigation.openSearch()}
        ><Icon icon="search-md" size={15} /></IconButton
      >
    </div>
    <div class="min-h-0 flex-1 overflow-auto px-2 pt-2 pb-16">
      <div data-home-invites>
        <Requests
          {invites}
          {requests}
          title={homeText(lang, "invitesAndRequests")}
          {lang}
          variant="list"
          onjoin={services.navigation.callbacks.answerInvite}
          onanswer={services.navigation.callbacks.answerRequest}
        />
      </div>
      {#if $inbox.error}<ErrorState
          title={t("Não foi possível carregar a caixa de entrada.")}
          compact
          onretry={() => {
            if (current()) void owner.refresh(opening);
          }}
          retryLabel={t("Tentar de novo")}
        />{:else}<ThreadInbox
          {rows}
          me={$personal.me?.email ?? ""}
          {loading}
          selected={working?.key ?? null}
          {t}
          {ago}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          onopen={(row) => open(row)}
          empty={invites.length + requests.length
            ? ""
            : t("Nada pra você agora.")}
        />{/if}
    </div>
  </div>
  <div
    data-home-workspace
    data-item={working?.key}
    class="min-h-0 min-w-0 flex-1"
  >
    {#if working}
      {#key working.key}<TaskWorkspace
          {services}
          {drafts}
          book={working.book}
          thread={working.thread}
          title={working.title}
          summary={working.summary}
          onchanged={() => {
            if (current()) owner.changed(opening);
          }}
          onopen={() => {
            if (!working || !current()) return;
            services.actions.navigate({
              roomId: working.book,
              thread: working.thread,
            });
          }}
          onclose={() => (working = null)}
        />{/key}
    {:else if !loading}<div
        data-home-empty
        class="flex h-full flex-col items-center justify-center gap-1 px-6 py-14 text-center"
      >
        <p class="m-0 text-sm font-medium">
          {rows.length
            ? t("Escolha uma thread da lista.")
            : t("Nada pra você agora.")}
        </p>
        {#if !rows.length}<p class="m-0 max-w-80 text-sm text-muted-foreground">
            {t(
              "Mande algo na caixa acima. Quando alguém precisar de você, aparece aqui.",
            )}
          </p>{/if}
      </div>{/if}
  </div>
</section>
