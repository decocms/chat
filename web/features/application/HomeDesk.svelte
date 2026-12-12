<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import { get } from "svelte/store";
  import HomeBriefing from "./HomeBriefing.svelte";
  import { paneFocus } from "../room-layout/focus";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { ApplicationRoomList } from "./shellTypes";
  import { deskSides, type InboxDesk } from "./inboxDesk";
  import type { InboxListRow } from "./threadInbox";
  /**
   * The desktop Home (Pamela's Inbox v2): the Inbox's one list stands in the app's sidebar (InboxList); this is what is
   * beside it. Nothing open: the briefing (HomeBriefing), a short title, two sentences and up to three buttons that
   * light their row in the list. A row or a button opens the thread or the conversation here: the room itself
   * (RoomScene, as a DM beside the DM list), opened as a look that reads it (`/b/:id?t=…&inbox=1`, services: peek +
   * reads), so its red number goes here and in the room. The open item is the route: Back steps through what you
   * opened; Esc or the rail's cube go back to the briefing. Nothing opens by itself (that would read a thread you did
   * not pick). Keys: j/k move in the list, Enter / o open, Esc close.
   */
  let {
    owner,
    binding,
    services,
    desk,
    room,
  }: {
    owner: ApplicationInbox;
    binding: InboxBinding;
    services: BrowserApplicationServices;
    desk: InboxDesk;
    /** The room the list opened (AppShell's room view), with the list's header and Done. */
    room?: Snippet<[ApplicationRoomList]>;
  } = $props();
  const opening = untrack(() => binding),
    inbox = untrack(() => owner.state),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    done = untrack(() => desk.done),
    t = untrack(() => services.t);
  // The sidebar's rows in its order, its threads then its conversations (inboxDesk.ts deskSides); rows marked done
  // here leave it at once (the server's next read has them done too, for_you done = 1).
  const sides = $derived(
    deskSides($inbox, $personal.me, $personal.seen, $done),
  );
  const rows = $derived([...sides.threads, ...sides.talks]);
  // Before the first page the briefing waits ("Você" is always a row, so the rows are never empty): it must not say
  // "Zerado" for a moment.
  const loading = $derived(
    !$inbox.threads.length &&
      ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );

  // The briefing's clock: its date line and its phrase follow the hour.
  let now = $state(Date.now());
  onMount(() => {
    // A new binding reads the list again: what was marked done before is in that read.
    desk.done.set(new Set());
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => {
      clearInterval(timer);
      desk.lit.set(null);
    };
  });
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
    desk.lit.set(null);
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
    // Not into "Você", pinned on top: it is not a thread of the list's flow.
    const flow = rows.filter((row) => row.section !== "pinned");
    const at = flow.findIndex((row) => row.key === key);
    const next = at < 0 ? undefined : (flow[at + 1] ?? flow[at - 1]);
    done.set(new Set([...get(done), key]));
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
    {:else if !loading}<HomeBriefing
        {rows}
        {t}
        locale={services.locale}
        {now}
        onopen={(row) => show(row)}
        onlight={(key) => desk.lit.set(key)}
      />{/if}
  </div>
</section>
