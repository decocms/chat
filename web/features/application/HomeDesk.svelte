<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import { get } from "svelte/store";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { personVersion } from "../home/model";
  import Requests from "../app-navigation/Requests.svelte";
  import { searchShortcut } from "../app-navigation/shortcut";
  import { homeText } from "../home/copy";
  import ThreadInbox from "./ThreadInbox.svelte";
  import { paneFocus } from "../room-layout/focus";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { ApplicationRoomList } from "./shellTypes";
  import { inboxNeedsYou } from "../waits/model";
  import {
    conversationRows,
    inboxListRows,
    threadInboxRows,
    type InboxListRow,
  } from "./threadInbox";
  /**
   * The desktop Home (Gimenes, mock inbox-ux "Proposta"): on the left the
   * Inbox, one list of the threads that are for you in all your rooms (ThreadInbox: the
   * room sidebar's rows, with the room's name), open ones first, then the done
   * ones. On the right the thread you opened: the room itself (RoomScene, as a DM beside the DM list), opened as a
   * look that reads that thread (`/b/:id?t=…&inbox=1`, services: peek + reads), so its red number goes here and in
   * the room. The open thread is the route: Back steps through what you opened. Nothing opens by itself (that would
   * read a thread you did not pick). No action on a row: no ✓, no dismiss. Your room invites and message requests
   * stay on top (Requests, Pamela 2026-12-09). Keys: j/k move, Enter / o open, Esc close.
   */
  let {
    owner,
    binding,
    services,
    room,
  }: {
    owner: ApplicationInbox;
    binding: InboxBinding;
    services: BrowserApplicationServices;
    /** The room the list opened (AppShell's room view), with the list's header and Done. */
    room?: Snippet<[ApplicationRoomList]>;
  } = $props();
  const opening = untrack(() => binding),
    inbox = untrack(() => owner.state),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  // Threads marked done from the open thread's status: they leave the list at once (the server's next read has them
  // done too, for_you done = 1), so a read that lands before the room wrote it does not bring them back.
  let doneHere = $state(new Set<string>());
  // One list (Pamela's v2): the threads that are for you and your conversations (DMs, "Você", groups), newest
  // first; a conversation older than the threads loaded so far waits for them (threadInbox.ts inboxListRows).
  const rows = $derived(
    inboxListRows(
      threadInboxRows($inbox.threads, $personal.me),
      conversationRows($personal.me, $personal.seen),
      $inbox.phase === "ready" && !$inbox.next,
    ).filter((row) => !doneHere.has(row.key)),
  );
  // The server's count (every thread that waits on you), not only the pages loaded so far.
  const unread = $derived(inboxNeedsYou($personal.me).count);
  const invites = $derived($personal.me?.invites ?? []),
    requests = $derived($personal.me?.requests ?? []);
  const loading = $derived(
    !rows.length && ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );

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

  /** The thread open beside the list: the route's (`?inbox=1`), so Back and Forward follow what you opened. */
  const open = $derived.by(() => {
    const route = $application.route;
    return route.kind === "room" && route.target.inbox === true
      ? {
          key: `${route.target.roomId}/${route.target.thread || "main"}`,
          roomId: route.target.roomId,
          thread: route.target.thread || "main",
        }
      : null;
  });
  let cursor = $state<string | null>(null);
  $effect(() => {
    if (open) cursor = open.key;
  });
  function show(row: InboxListRow, replace = false) {
    if (!current()) return;
    cursor = row.key;
    services.actions.navigate(
      row.kind === "thread"
        ? { roomId: row.item.book_id, thread: row.item.thread, inbox: true }
        : { roomId: row.roomId, thread: "main", inbox: true },
      replace,
    );
  }
  function close() {
    if (current() && open) services.actions.navigate("/");
  }
  /** Marked done here: its row leaves the list (ThreadInbox animates it out) and the next thread opens in its place,
   *  or the one above when it was the last (Gimenes: "avança para a próxima thread"; opening it reads it). None left:
   *  the empty state. The done thread is not a step of Back. */
  function advance(key: string) {
    if (!current()) return;
    const at = rows.findIndex((row) => row.key === key);
    const next = at < 0 ? undefined : (rows[at + 1] ?? rows[at - 1]);
    doneHere = new Set([...doneHere, key]);
    if (next) show(next, true);
    else services.actions.navigate("/", true);
    owner.changed(opening);
  }
  const list = $derived.by((): ApplicationRoomList | null => {
    const value = open;
    if (!value) return null;
    return {
      onroom: () => {
        if (current())
          services.actions.navigate({
            roomId: value.roomId,
            thread: value.thread,
            inbox: false,
          });
      },
      onclose: close,
      ondone: (thread) => advance(`${value.roomId}/${thread}`),
    };
  });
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
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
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
      show(rows[index]!);
    }
  }
</script>

<svelte:window onkeydown={keys} />

<section
  data-home-desk
  aria-label={t("Caixa de entrada")}
  class="relative flex h-full min-h-0 min-w-0 flex-1 flex-row font-sans text-foreground"
>
  <!-- The app shell's home surface (AppShell) is the frame behind the list and the empty state; the room the list
       opens draws its own frame (RoomLayoutFrame), as a DM's does beside the DM list. -->
  <div
    data-home-list
    class="my-2 flex min-h-0 w-[420px] shrink-0 flex-col border-r border-border"
  >
    <div
      data-home-inbox-head
      class="flex h-13 shrink-0 items-center gap-2 border-b border-border px-4"
    >
      <h2 class="m-0 text-sm font-medium">{t("Caixa de entrada")}</h2>
      {#if unread}<!-- Every notification number is red (Gimenes). --><span
          data-home-inbox-count
          class="min-w-5 rounded-full bg-destructive px-1.5 text-center text-[11px] leading-5 font-medium text-destructive-foreground tabular-nums"
          >{unread}</span
        >{/if}
      <!-- The list's keys (handled in keys() below). Search is in the rail and ⌘K, not here (Gimenes, mock topbar-ux "C"). -->
      <span
        data-home-inbox-keys
        aria-hidden="true"
        class="ml-auto shrink-0 text-xs text-muted-foreground">j / k · ↵</span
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
          selected={open?.key ?? null}
          {t}
          {ago}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          onopen={(row) => show(row)}
          more={!!$inbox.next}
          onmore={() => {
            if (current()) void owner.loadMore(opening);
          }}
          empty={invites.length + requests.length
            ? ""
            : t("Nada pra você agora.")}
        />{/if}
    </div>
  </div>
  <div
    data-home-workspace
    data-item={open?.key}
    class={["min-h-0 min-w-0 flex-1", !(open && room) && "my-2 mr-2"]}
  >
    {#if open && list && room}<div
        data-room-root
        class="h-full min-h-0 min-w-0 overflow-hidden"
      >
        {@render room(list)}
      </div>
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
            {t("Quando alguém precisar de você, aparece aqui.")}
          </p>{/if}
        <button
          type="button"
          data-home-search
          class="mt-4 flex h-8 w-64 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-muted px-2.5 text-left font-sans text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => services.navigation.openSearch()}
          ><Icon icon="search-md" size={14} class="shrink-0" /><span
            class="min-w-0 flex-1 truncate">{t("Buscar em tudo")}</span
          ><kbd
            class="shrink-0 rounded border border-border bg-background px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground"
            >{searchShortcut}</kbd
          ></button
        >
      </div>{/if}
  </div>
</section>
