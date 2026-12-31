<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { get } from "svelte/store";
  import { paneFocus } from "../room-layout/focus";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { ApplicationRoomList } from "./shellTypes";
  import { editable, moveKey, stepKey } from "./listKeys";
  import {
    inboxTarget,
    inboxThreadRows,
    threadKey,
    type ThreadInboxRow,
  } from "./threadInbox";
  /**
   * The desktop Home's page (Gimenes, Inbox v3), right of the app's sidebar (SmartSidebar: Conversas, or the
   * DMs). Nothing open: `idle` (AppShell: the smart Inbox opening, or why it could not open; Pamela's notice,
   * HomeNotice, is gone: `/` lands in the smart Inbox, Pamela 2026-12-17). A thread the Inbox's list opened: the room itself
   * (RoomScene, as a DM beside the DM list), opened as a look that reads that thread (`/b/:id?t=…&inbox=1`,
   * services: peek + reads), so its red number goes here and in the room. The open thread is the route: Back steps
   * through what you opened. Nothing opens by itself (that would read a thread you did not pick).
   * Keys: j/k (or ↓/↑) move in the sidebar's list, Enter / o open, Esc closes the thread, then leaves the Inbox for
   * the DMs. Alt+↓ / Alt+↑ open the next / previous row from anywhere on the page, the composer too: read a thread,
   * go to the next one without the mouse (Viktor: a keyboard user works the list with you).
   */
  let {
    owner,
    binding,
    services,
    room,
    idle,
  }: {
    owner: ApplicationInbox;
    binding: InboxBinding;
    services: BrowserApplicationServices;
    /** The room the list opened (AppShell's room view), with the list's header and Done. */
    room?: Snippet<[ApplicationRoomList]>;
    /** Beside the list with no thread open (AppShell: the smart Inbox opening, or its error and retry). */
    idle?: Snippet;
  } = $props();
  const opening = untrack(() => binding),
    inbox = untrack(() => owner.state),
    personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  // The Inbox's rows, in the sidebar's order (one list, newest first): Done opens the next one.
  const rows = $derived(
    inboxThreadRows(
      facts.current,
      "threads",
      new Set($inbox.threads.map((thread) => threadKey(thread))),
      personal.current.me?.notification_level,
    ),
  );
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
    services.actions.navigate({ ...inboxTarget(row), inbox: true }, replace);
  }
  /** Closing the thread keeps the Inbox's list in the sidebar. */
  function close() {
    if (current() && open) services.actions.navigate("/?inbox");
  }
  /** Marked done here: its row leaves the list (ThreadInbox animates it out) and the next thread opens in its place,
   *  or the one above when it was the last (Gimenes: "avança para a próxima thread"; opening it reads it). None left:
   *  `/?inbox`, which opens the smart Inbox (AppShell). The done thread is not a step of Back. */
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
  function keys(event: KeyboardEvent) {
    if (current() && !event.defaultPrevented && stepKey(event)) return;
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
    if (event.key === "Escape") {
      if (get(paneFocus)) {
        event.preventDefault();
        paneFocus.set(false);
      } else if (open) {
        event.preventDefault();
        close();
      }
      return;
    }
    moveKey(event);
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
    class={[
      "min-h-0 min-w-0 flex-1",
      // Nothing open: right of the Inbox's box, which the page runs under (AppShell `data-list-open`).
      !(open && room) && "my-2 mr-2 in-data-list-open:ml-[281px]",
    ]}
  >
    {#if open && list && room}<div
        data-room-root
        class="h-full min-h-0 min-w-0 overflow-hidden"
      >
        {@render room(list)}
      </div>
    {:else}{@render idle?.()}{/if}
  </div>
</section>
