<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import { get } from "svelte/store";
  import { paneFocus } from "../room-layout/focus";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { ApplicationRoomList } from "./shellTypes";
  import HomeNotice from "./HomeNotice.svelte";
  import { threadInboxRows, type ThreadInboxRow } from "./threadInbox";
  /**
   * The desktop Home's page (Gimenes, Inbox v3), right of the app's sidebar (HomeSidebar: Threads, Salas or DMs).
   * Nothing open: Pamela's notice (HomeNotice). A thread the Inbox's list opened: the room itself (RoomScene, as a
   * DM beside the DM list), opened as a look that reads that thread (`/b/:id?t=…&inbox=1`, services: peek + reads),
   * so its red number goes here and in the room. The open thread is the route: Back steps through what you opened.
   * Nothing opens by itself (that would read a thread you did not pick).
   * Keys: j/k move in the sidebar's list, Enter / o open, Esc closes the thread, then leaves Threads for Salas or DMs.
   */
  let {
    owner,
    binding,
    services,
    inbox: inboxMode,
    room,
  }: {
    owner: ApplicationInbox;
    binding: InboxBinding;
    services: BrowserApplicationServices;
    /** The sidebar shows the Inbox's list (`/?inbox`, or a thread it opened). */
    inbox: boolean;
    /** The room the list opened (AppShell's room view), with the list's header and Done. */
    room?: Snippet<[ApplicationRoomList]>;
  } = $props();
  const opening = untrack(() => binding),
    inbox = untrack(() => owner.state),
    done = untrack(() => owner.done),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  // The Inbox's rows, in the sidebar's order: Done opens the next one.
  const rows = $derived(
    threadInboxRows($inbox.threads, $personal.me, $personal.activity).filter(
      (row) => !$done.has(row.key),
    ),
  );
  const loading = $derived(
    !rows.length && ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );
  // The notice's clock: its date line follows the day.
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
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
  function show(row: ThreadInboxRow, replace = false) {
    if (!current()) return;
    services.actions.navigate(
      { roomId: row.item.book_id, thread: row.item.thread, inbox: true },
      replace,
    );
  }
  /** Closing the thread keeps the Inbox's list in the sidebar. */
  function close() {
    if (current() && open) services.actions.navigate("/?inbox");
  }
  /** Marked done here: its row leaves the list (ThreadInbox animates it out) and the next thread opens in its place,
   *  or the one above when it was the last (Gimenes: "avança para a próxima thread"; opening it reads it). None left:
   *  the notice. The done thread is not a step of Back. */
  function advance(key: string) {
    if (!current()) return;
    const at = rows.findIndex((row) => row.key === key);
    const next = at < 0 ? undefined : (rows[at + 1] ?? rows[at - 1]);
    if (next) show(next, true);
    else services.actions.navigate("/?inbox", true);
    owner.markDone(opening, key);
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
  /** The rows of the sidebar's list in view (HomeSidebar's active tab): the Inbox's rows, the rooms' or the DMs'. */
  const visibleRows = () => [
    ...document.querySelectorAll<HTMLElement>(
      "[data-home-pane][data-active] :is([data-dm] > a, [data-sala] > a, [data-thread-inbox-row])",
    ),
  ];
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
    // Esc: out of the full-screen thing first, then the open thread closes, then the Inbox gives way to the DMs.
    if (event.key === "Escape") {
      if (get(paneFocus)) {
        event.preventDefault();
        paneFocus.set(false);
      } else if (open) {
        event.preventDefault();
        close();
      } else if (inboxMode) {
        event.preventDefault();
        services.actions.home();
      }
      return;
    }
    if (!["j", "k", "ArrowDown", "ArrowUp", "o"].includes(event.key)) return;
    const items = visibleRows();
    if (!items.length) return;
    const focused = items.findIndex((row) => row === document.activeElement);
    const at =
      focused >= 0
        ? focused
        : items.findIndex((row) => row.getAttribute("aria-current") === "page");
    if (event.key === "o") {
      if (focused < 0) return;
      event.preventDefault();
      items[focused]!.click();
      return;
    }
    const down = event.key === "j" || event.key === "ArrowDown";
    const next =
      items[
        Math.max(
          0,
          Math.min(items.length - 1, at < 0 ? 0 : at + (down ? 1 : -1)),
        )
      ];
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.scrollIntoView({ block: "nearest" });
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
    {:else}<HomeNotice
        {rows}
        {loading}
        {t}
        locale={services.locale}
        {now}
        onopen={(row) => show(row)}
      />{/if}
  </div>
</section>
