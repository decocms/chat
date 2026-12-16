import {
  ASK_LIFE_MS,
  type Room,
  type RoomEvent,
  type Message,
} from "../../../shared/room";
import { roomHasThread } from "../../../shared/call";
import type { RoomCommand } from "../../../shared/commands";
import { visibleChatMessages } from "../chat/privacy";
import {
  approvedPermission,
  askLines,
  askAnswer,
  heldByComposer,
  threadBody,
} from "../composer/asks";
import { replyIndex, type ReplyIndex } from "../chat-interactive/eligibility";
import {
  askAgent,
  foldMessages,
  standaloneLines,
  systemJoins,
  type AskLineKind,
  type Standalone,
} from "../chat/model";

export const CHAT_WINDOW = 60,
  /** A phone shows 3-5 messages: it draws 8, then 8 more while they do not fill the chat or the person scrolls up (Gimenes #6050, #6064). */
  CHAT_WINDOW_PHONE = 8,
  /** A computer draws 20, then 20 more while they do not fill the chat or the person scrolls up, like a phone. 60 at
   *  once was about half of a room switch's longest frame (local profile: 150-180 ms with 60, 82-88 ms with 20). */
  CHAT_WINDOW_DRAW = 20,
  MESSAGE_SEARCH_PAGES = 15,
  /** How many rows a jump to a message draws after it. The window ends there: a jump to an old message drew every
   *  row from it to the newest, and a #m1 link in a room of 1,200 messages drew 1,200 rows (250k DOM nodes). */
  JUMP_AFTER = 20,
  /** The most unfolded rows in the chat window, also when it moves through cached history. */
  MAX_DRAWN = 300,
  /** How long a jump to a message owns the scroll: long enough for a smooth scroll to land. */
  JUMP_SETTLE_MS = 900;
export type KeepChat = "stay" | "anchor" | boolean | undefined;
/** Where a window that ends at `end` starts, so it holds `count` rows as the chat draws them: messages that `joins`
 *  folds into the row before them (a run of approvals or of system lines, chat/model.ts foldMessages) count as that one row, and the
 *  window never starts inside such a run. A run of 22 approvals is one row, not 22: else it filled the window and the
 *  chat drew one line. */
export function windowStart<M>(
  all: readonly M[],
  end: number,
  count: number,
  joins: (previous: M, current: M) => boolean,
) {
  let start = end,
    rows = 0;
  while (start > 0 && rows < count) {
    start--;
    while (start > 0 && joins(all[start - 1], all[start])) start--;
    rows++;
  }
  return start;
}
export type ScrollMetrics = { top: number; height: number; client: number };
export type ScrollAnchor = { id: number; offset: number };
export type ScrollCapture = ScrollMetrics & {
  scope: number;
  anchor?: ScrollAnchor;
};
export type ChatSurface = {
  connected(): boolean;
  metrics(): ScrollMetrics;
  top(value: number): void;
  anchor?(edge?: "first" | "last"): ScrollAnchor | undefined;
  offset?(id: number): number | undefined;
  message(id: number): {
    /** Scrolls the message to the middle of the chat: smoothly, or at once (instant, or reduced motion). */
    reveal(instant?: boolean): void;
    highlight(): void;
    /** Whether the message is already in the middle (or as close as the scroll can bring it). */
    centered(): boolean;
  } | null;
  /** `older`: the "Carregando…" line came into view (or is still in view after a render). */
  listen(scroll: () => void, growth: () => void, older: () => void): () => void;
};
export function createChatViewport(options: {
  current(): boolean;
  send(command: RoomCommand): boolean;
  render(keep?: KeepChat): void;
  selectThread(thread: string): void;
  notice(kind: "searching" | "missing" | "offline"): void;
  schedule?: (callback: () => void, milliseconds: number) => unknown;
  cancel?: (timer: unknown) => void;
  /** How many messages the chat draws at first, and adds per scroll-back step. */
  size?: () => number;
}) {
  const size = options.size ?? (() => CHAT_WINDOW);
  let active = true,
    room: Room | null = null,
    thread = "main",
    connectionGeneration = -1,
    scope = 0,
    live = false,
    count = size(),
    pinned = true,
    windowEnd: number | null = null,
    // The window ends before the newest message because of a jump: at its bottom, the next rows draw, not the newest.
    jumped = false;
  type HistoryRead = {
    before: number;
    initialObserver: boolean;
    fill: boolean;
    timer: unknown | null;
  };
  let startedHistory = false;
  const reads = new Map<string, HistoryRead>(),
    done = new Set<string>(),
    filled = new Set<string>(),
    failedReads = new Set<string>(),
    deferred = new Set<unknown>();
  let pending: { id: number; pages: number; scope: number } | null = null,
    timer: unknown | null = null,
    // A jump to a message in flight (a quote, a search hit, a #m link): until it lands, scroll events, the re-pin
    // at the bottom and the scroll-back must not move the chat. Any scrollTop write cancels a smooth scroll: a
    // late scroll event from the previous position re-pinned the chat and sent it back to the bottom.
    jump: { id: number; timer: unknown } | null = null,
    surface: ChatSurface | null = null,
    stop: (() => void) | null = null,
    lastTop = 0;
  const schedule =
    options.schedule ?? ((callback, ms) => setTimeout(callback, ms));
  const cancel =
    options.cancel ??
    ((value) => clearTimeout(value as ReturnType<typeof setTimeout>));
  const current = () =>
    active && !!room && room.members.includes(room.me) && options.current();
  const owns = (ticket: number) => current() && ticket === scope;
  const messages = () =>
    room?.messages.filter((message) => message.thread === thread) ?? [];
  // The viewport can select, grow and reveal many times between room updates. Read the current snapshot's
  // history once. Do not keep old room or thread projections; sync, reset and dispose discard this cache.
  let projection: {
    shown: Room;
    thread: string;
    list: Message[];
    replies: ReplyIndex;
    standalone: Standalone;
    asks: (message: Message) => AskLineKind;
    /** When the first question the composer holds passes ASK_LIFE_MS: it leaves the composer for a line here. */
    expires: number;
  } | null = null;
  let expiry: unknown = null;
  function project(shown: Room) {
    const now = Date.now();
    if (
      !projection ||
      projection.shown !== shown ||
      projection.thread !== thread ||
      now > projection.expires
    ) {
      const replies = replyIndex(shown.messages),
        visible = visibleChatMessages(shown, thread);
      const expires = Math.min(
        ...visible
          .filter((message) => heldByComposer(shown, message, replies, now))
          .map((message) => message.ts + ASK_LIFE_MS),
      );
      projection = {
        shown,
        thread,
        // Questions that the composer holds and the answers their compact lines say are not drawn.
        list: threadBody(shown, visible, replies, now),
        replies,
        standalone: standaloneLines(shown),
        asks: askLines(shown, replies),
        expires,
      };
      // The room may not change when a question expires: draw its line at the deadline.
      if (expiry !== null) {
        cancel(expiry);
        deferred.delete(expiry);
      }
      expiry = Number.isFinite(expires)
        ? later(() => options.render("stay"), expires - now + 1)
        : null;
    }
    return projection;
  }
  const visibleMessages = () => (room ? project(room).list : []);
  const endOf = (all: Message[]) => {
    if (windowEnd === null) return all.length;
    const index = all.findIndex((message) => message.id === windowEnd);
    return index < 0 ? all.length : index + 1;
  };
  /** Whether the chat folds `current` into the row of `previous` (chat/model.ts foldMessages). */
  const joiner = (shown: Room) => {
    const replies = project(shown).replies;
    const approved = (message: Message) =>
      approvedPermission(shown, message, replies);
    const { standalone, asks } = project(shown);
    return (previous: Message, current: Message) =>
      systemJoins(previous, current, standalone, asks) ||
      (askAgent(previous) === askAgent(current) &&
        approved(current) &&
        approved(previous));
  };
  /** The window over what the thread body draws: its end, and a start `count` drawn rows before it. */
  const range = (all: Message[]) => {
    const end = endOf(all);
    if (!room || end <= count) return { start: Math.max(0, end - count), end };
    return { start: windowStart(all, end, count, joiner(room)), end };
  };
  // A new first member changes the DOM id of a folded row. Find the row that still contains the anchor.
  function anchorOffset(target: ChatSurface, id: number) {
    const offset = target.offset?.(id);
    if (offset !== undefined || !room || !target.offset) return offset;
    const all = visibleMessages();
    const { start, end } = range(all);
    const list = all.slice(start, end);
    if (!list.some((message) => message.id === id)) return;
    // Use the same rows as Chat.svelte. An approval can stand alone or belong to a different day's group.
    const shown = room;
    const { replies, asks, standalone } = project(shown);
    const rows = foldMessages(
      list,
      {
        approved: (m) => approvedPermission(shown, m, replies),
        held: (m) => heldByComposer(shown, m, replies),
        line: asks,
      },
      standalone,
    );
    const row = rows.find((m) =>
      (m.system ?? m.approvals ?? m.group)?.some((member) => member.id === id),
    );
    if (row && row.id !== id) return target.offset(row.id);
  }
  /** At the bottom of a window that a jump ended before the newest message: draw the next step of rows below it, and
   *  keep the rows above, so the reader does not skip to the newest message. False when nothing is below. */
  function newer() {
    const all = visibleMessages(),
      index = all.findIndex((message) => message.id === windowEnd);
    if (!room || index < 0 || index === all.length - 1) {
      jumped = false;
      return false;
    }
    const end = Math.min(all.length - 1, index + size()),
      joins = joiner(room);
    for (let at = index + 1; at <= end; at++)
      if (!joins(all[at - 1], all[at])) count++;
    const sliding = count > MAX_DRAWN;
    count = Math.min(count, MAX_DRAWN);
    windowEnd = all[end].id;
    if (end === all.length - 1) jumped = false;
    options.render(sliding ? "anchor" : "stay");
    return true;
  }
  /** Prepend cached/server rows, dropping rows at the opposite end once the window is full. */
  function extendOlder(amount: number, keepId?: number) {
    if (count + amount <= MAX_DRAWN) {
      count += amount;
      return false;
    }
    const all = visibleMessages();
    const { start, end } = range(all);
    if (!room) return false;
    const joins = joiner(room);
    const first = windowStart(all, start, amount, joins);
    let added = 0;
    for (let at = first; at < start; at++)
      if (at === first || !joins(all[at - 1], all[at])) added++;
    const drop = Math.max(0, count + added - MAX_DRAWN);
    count = Math.min(count + amount, MAX_DRAWN);
    if (!drop) return false;
    const nextEnd = windowStart(all, end, drop, joins);
    if (!nextEnd) return false;
    // Keep the last visible row, even when the first visible row anchors the scroll. Drop rows from the start instead.
    if (keepId !== undefined)
      for (let at = nextEnd; at < end; at++)
        if (all[at].id === keepId) return false;
    windowEnd = all[nextEnd - 1].id;
    jumped = nextEnd < all.length;
    pinned = false;
    return true;
  }
  const freezeWindow = () => {
    windowEnd ??= visibleMessages().at(-1)?.id ?? null;
  };
  const complete = () =>
    !!room &&
    (!!room.complete || !!room.full?.includes(thread) || done.has(thread));
  function clearTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }
  function later(callback: () => void, milliseconds: number) {
    const ticket = scope;
    const value = schedule(() => {
      deferred.delete(value);
      if (owns(ticket)) callback();
    }, milliseconds);
    deferred.add(value);
    return value;
  }
  function endJump() {
    if (jump) cancel(jump.timer);
    jump = null;
  }
  function detach() {
    stop?.();
    stop = null;
    surface = null;
    clearTimer();
    endJump();
    pending = null;
    for (const value of deferred) cancel(value);
    deferred.clear();
  }
  function clearReads(keep?: HistoryRead) {
    for (const [key, value] of reads) {
      if (value === keep) continue;
      if (value.timer !== null) cancel(value.timer);
      if (value.fill) filled.delete(key);
      reads.delete(key);
    }
  }
  function bottom() {
    if (current() && surface?.connected() && pinned)
      surface.top(surface.metrics().height);
  }
  function pull(fill = false, observer = false) {
    if (!current() || thread.startsWith("pre:") || reads.has(thread)) return;
    const selected = thread,
      operation: HistoryRead = {
        before: messages()[0]?.id ?? 0,
        initialObserver: !startedHistory && observer && !live,
        fill,
        timer: null,
      };
    startedHistory = true;
    const ownsRead = () => current() && reads.get(selected) === operation;
    failedReads.delete(selected);
    reads.set(selected, operation);
    let sent = false;
    try {
      sent = options.send({
        t: "older",
        thread: selected,
        before: operation.before,
      });
    } catch {
      /* A failed queued read owns no pending response. */
    }
    // A passive render must not turn a failed initial fill into an automatic
    // retry. Keep its attempt marker; explicit loadOlder/go or a fresh snapshot
    // may initiate another owned read.
    const failed = () => {
      if (!ownsRead()) return;
      const ticket = scope;
      reads.delete(selected);
      failedReads.add(selected);
      pending = null;
      clearTimer();
      options.notice("offline");
      if (owns(ticket)) later(() => options.render("stay"), 0);
    };
    if (!sent) failed();
    else if (ownsRead()) operation.timer = schedule(failed, 10_000);
  }
  function reveal(id: number) {
    if (!current() || !surface?.connected()) return false;
    const ticket = scope,
      previousSurface = surface,
      element = surface.message(id);
    if (!element) return false;
    pinned = false;
    freezeWindow();
    endJump();
    const landing = { id, timer: null as unknown };
    landing.timer = schedule(() => {
      if (jump !== landing) return;
      jump = null;
      if (!owns(ticket) || surface !== previousSurface || !surface.connected())
        return;
      // Something still moved the chat mid-way (a late image, a render): put the message in the middle at once.
      const target = surface.message(id);
      if (target && !target.centered()) target.reveal(true);
      lastTop = surface.metrics().top;
    }, JUMP_SETTLE_MS);
    jump = landing;
    element.reveal();
    if (owns(ticket) && surface === previousSurface && surface.connected())
      element.highlight();
    return true;
  }
  function go(id: number, requested?: string) {
    if (!current() || !room || !Number.isSafeInteger(id) || id <= 0) return;
    const identity = [room.id, room.me, connectionGeneration] as const;
    const loaded = room.messages.find((message) => message.id === id);
    const message =
      loaded &&
      visibleChatMessages(room, loaded.thread).some((value) => value.id === id)
        ? loaded
        : undefined;
    const wanted = message?.thread || requested;
    if (wanted && wanted !== thread && roomHasThread(room, wanted)) {
      options.selectThread(wanted);
      if (
        !current() ||
        !room ||
        room.id !== identity[0] ||
        room.me !== identity[1] ||
        connectionGeneration !== identity[2] ||
        thread !== wanted
      )
        return;
    }
    // Your answer to your Claude's question is said by the question's compact line (AskLine): go there.
    if (message?.reply_to && askAnswer(room, message)) {
      go(message.reply_to, wanted);
      return;
    }
    // Your Claude's question that waits is in the composer, not in the thread (ComposerAsk): its thread is the place.
    if (message && heldByComposer(room, message)) {
      pending = null;
      clearTimer();
      return;
    }
    const ticket = scope;
    const found = reveal(id);
    if (!owns(ticket)) return;
    if (found) {
      pending = null;
      clearTimer();
      return;
    }
    if (message) {
      const all = visibleMessages(),
        index = all.findIndex((value) => value.id === id);
      if (index >= 0) {
        // Draw a window around the message, not every row from it to the newest.
        const end = Math.min(all.length, index + 1 + JUMP_AFTER);
        windowEnd = end < all.length ? all[end - 1].id : null;
        jumped = windowEnd !== null;
        count = CHAT_WINDOW;
        // The rows draw after this call: until the reveal unpins, a render at the bottom would drop the window.
        if (jumped) pinned = false;
        options.render(true);
        if (!owns(ticket)) return;
        const shown = reveal(id);
        if (!owns(ticket)) return;
        if (shown) {
          pending = null;
          clearTimer();
          return;
        }
      }
    }
    if (pending?.id === id && pending.scope === scope) return;
    clearTimer();
    pending = { id, pages: 1, scope };
    options.notice("searching");
    if (owns(ticket)) pull();
  }
  function loadOlder(observer = false) {
    if (!current() || thread.startsWith("pre:") || reads.has(thread)) return;
    if (room && range(visibleMessages()).start > 0) {
      options.render(extendOlder(size()) ? "anchor" : true);
      return;
    }
    if (!complete() && (messages().length || failedReads.has(thread)))
      pull(false, observer);
  }
  function stalePage(target: string, before?: number) {
    const read = reads.get(target);
    return read !== undefined && before !== undefined && read.before !== before;
  }
  return {
    historyStart(page: { thread: string; before: number; dataOnly: boolean }) {
      if (
        page.thread !== thread ||
        pinned ||
        pending ||
        jump ||
        (!page.dataOnly && !stalePage(thread, page.before))
      )
        return;
      const all = visibleMessages();
      return all[range(all).start]?.id;
    },
    sync(
      next: Room,
      selected: string,
      generation: number,
      authoritative: boolean,
      fresh = false,
      historyStart?: number,
    ) {
      if (!active) return false;
      if (!next.members.includes(next.me)) {
        scope++;
        detach();
        clearReads();
        room = null;
        projection = null;
        done.clear();
        filled.clear();
        failedReads.clear();
        return true;
      }
      const newConnection =
        !room ||
        room.id !== next.id ||
        room.me !== next.me ||
        connectionGeneration !== generation;
      const changedMessages =
        room?.messages !== next.messages || room?.origins !== next.origins;
      const changed = newConnection || selected !== thread;
      // A message link still searching when the room is replaced (the copy from IndexedDB by the live one, a
      // reconnect): the page asked on the old connection is dropped, so ask again on the new one (Gimenes #4843).
      const searching =
        pending &&
        (changed || fresh) &&
        room?.id === next.id &&
        room.me === next.me &&
        selected === thread
          ? pending.id
          : null;
      // A first observer GET can finish across the cache-to-live promotion.
      // Responses name only their thread, so do not retain a read if an earlier
      // request in this connection might still be able to deliver a page.
      const openingRead = reads.get(thread);
      const keepRead =
        fresh &&
        !changed &&
        !live &&
        authoritative &&
        !pending &&
        !next.complete &&
        !next.full?.includes(selected) &&
        openingRead?.initialObserver &&
        openingRead.before ===
          (next.messages.find((message) => message.thread === selected)?.id ??
            0)
          ? openingRead
          : undefined;
      if (changed || fresh) {
        scope++;
        detach();
        if (changed) {
          count = size();
          pinned = true;
          windowEnd = null;
          jumped = false;
        }
      }
      if (changed || fresh) clearReads(keepRead);
      if (newConnection) startedHistory = false;
      if (newConnection || fresh) {
        done.clear();
        filled.clear();
        failedReads.clear();
      }
      room = next;
      thread = selected;
      projection = null;
      // A late page can fill gaps inside the window. Keep its first row without counting the whole page again.
      if (historyStart !== undefined && !changed && !fresh) {
        const all = visibleMessages();
        const { start } = range(all);
        const index = all.findIndex((message) => message.id === historyStart);
        if (index >= 0 && index < start) {
          const joins = joiner(next);
          let added = 0;
          for (let at = index; at < start; at++)
            if (at === index || !joins(all[at - 1], all[at])) added++;
          const keepId =
            count + added > MAX_DRAWN
              ? surface?.anchor?.("last")?.id
              : undefined;
          extendOlder(added, keepId);
        }
      }
      if (keepRead) {
        // Only adopt a GET the new snapshot would ask for. Its response then
        // follows the same viewport policy as the live initial history fill.
        if (visibleMessages().length < CHAT_WINDOW) {
          keepRead.fill = true;
          filled.add(selected);
        } else clearReads();
      }
      if (
        windowEnd !== null &&
        changedMessages &&
        !visibleMessages().some((message) => message.id === windowEnd)
      ) {
        windowEnd = null;
        jumped = false;
      }
      connectionGeneration = generation;
      live = authoritative;
      // detach() above dropped the search; later() runs only while this scope still owns the viewport.
      if (searching !== null) later(() => go(searching), 0);
      return changed;
    },
    selection(): {
      list: Message[];
      previous: Message | undefined;
      more: boolean;
    } {
      if (!current() || !room || thread.startsWith("pre:"))
        return { list: [], previous: undefined, more: false };
      const all = visibleMessages(),
        { start, end } = range(all),
        list = all.slice(start, end);
      return {
        list,
        previous: all[start - 1],
        more:
          start > 0 ||
          ((!!all.length || failedReads.has(thread)) && !complete()),
      };
    },
    ensureFilled() {
      if (
        current() &&
        room &&
        live &&
        visibleMessages().length < CHAT_WINDOW &&
        !complete() &&
        !reads.has(thread) &&
        !filled.has(thread)
      ) {
        filled.add(thread);
        pull(true);
      }
    },
    loadOlder: () => loadOlder(),
    older(event: Extract<RoomEvent, { t: "older" }>, before?: number) {
      if (!current()) return;
      const read = reads.get(event.thread);
      // A socket fallback may have already advanced the cursor. Keep the merged
      // history, but do not let the previous HTTP page finish the current read.
      if (stalePage(event.thread, before)) return false;
      if (read?.timer !== null && read?.timer !== undefined) cancel(read.timer);
      reads.delete(event.thread);
      failedReads.delete(event.thread);
      if (!event.more) done.add(event.thread);
      if (event.thread !== thread) return;
      const ticket = scope,
        search = pending;
      // A search for a message draws nothing while it pages back: once found, the jump draws the window around it.
      if (!search) {
        const sliding = extendOlder(event.messages.length);
        options.render(read?.fill ? false : sliding ? "anchor" : true);
        return;
      }
      if (
        room &&
        visibleChatMessages(room, thread).some(
          (message) => message.id === search.id,
        )
      ) {
        pending = null;
        clearTimer();
        timer = schedule(() => {
          timer = null;
          if (owns(ticket) && pending === null) go(search.id);
        }, 50);
      } else if (event.more && search.pages < MESSAGE_SEARCH_PAGES) {
        search.pages++;
        pull();
      } else {
        pending = null;
        options.notice("missing");
        options.render("stay");
      }
    },
    go,
    attach(next: ChatSurface) {
      if (!current() || surface === next) return;
      stop?.();
      surface = next;
      lastTop = next.metrics().top;
      const ticket = scope;
      stop = next.listen(
        () => {
          if (!owns(ticket) || surface !== next || !next.connected()) return;
          const value = next.metrics();
          if (jump) {
            lastTop = value.top;
            return;
          }
          const wasPinned = pinned,
            atBottom = value.height - value.top - value.client < 80;
          if (atBottom && jumped && windowEnd !== null && newer()) {
            lastTop = next.metrics().top;
            return;
          }
          if (atBottom) pinned = true;
          else if (value.top < lastTop - 2) {
            pinned = false;
            freezeWindow();
          }
          lastTop = value.top;
          if (pinned && !wasPinned && windowEnd !== null) {
            // Back at the newest message: the rows that the reader drew above go (a window that fills the chat stays).
            windowEnd = null;
            count = Math.min(count, CHAT_WINDOW);
            options.render();
            return;
          }
        },
        () => {
          if (owns(ticket) && surface === next) bottom();
        },
        // The older line is in view (Gimenes #6078): load the next step. A jump owns the position until it ends.
        () => {
          if (owns(ticket) && surface === next && next.connected() && !jump)
            loadOlder(true);
        },
      );
    },
    detachSurface(expected: ChatSurface) {
      if (surface === expected) detach();
    },
    capture(withAnchor = false): ScrollCapture | null {
      if (!current() || !surface?.connected()) return null;
      const anchor = withAnchor ? surface.anchor?.() : undefined;
      return { ...surface.metrics(), scope, ...(anchor ? { anchor } : {}) };
    },
    afterRender(keep: KeepChat, before: ScrollCapture | null) {
      if (
        !current() ||
        !surface?.connected() ||
        !before ||
        before.scope !== scope
      )
        return;
      const ticket = scope,
        ownedSurface = surface;
      // A jump in flight owns the position: holding it here would cancel its smooth scroll. A bottom intent measured
      // before the jump waits too: on a cold #m link it sent the reader back to the bottom (Gimenes #4843). A real
      // bottom intent (own send, "latest") ends the jump first (followLatest).
      if (keep === "anchor") {
        const offset = before.anchor
          ? anchorOffset(ownedSurface, before.anchor.id)
          : undefined;
        if (offset !== undefined && before.anchor)
          ownedSurface.top(
            ownedSurface.metrics().top + offset - before.anchor.offset,
          );
        else ownedSurface.top(before.top);
      } else if (keep === "stay") {
        if (!jump) ownedSurface.top(before.top);
      } else if (keep)
        ownedSurface.top(
          before.top + ownedSurface.metrics().height - before.height,
        );
      else if (!jump) {
        windowEnd = null;
        jumped = false;
        pinned = true;
        bottom();
      }
      if (owns(ticket) && surface === ownedSurface) {
        const value = ownedSurface.metrics();
        lastTop = value.top;
      }
    },
    pinned: () => pinned,
    /** Explicit own-send/latest/force-bottom intent. Incoming peer messages do
     * not advance an unpinned window or grow its count. */
    followLatest() {
      if (current()) {
        endJump();
        // From a scrolled-back or jumped window to the newest message: the rows drawn above go.
        if (!pinned) count = Math.min(count, CHAT_WINDOW);
        windowEnd = null;
        jumped = false;
        pinned = true;
      }
    },
    defer: later,
    cancelSearch() {
      pending = null;
      clearTimer();
    },
    reset() {
      scope++;
      detach();
      room = null;
      projection = null;
      clearReads();
      done.clear();
      filled.clear();
      failedReads.clear();
      count = size();
      live = false;
      pinned = true;
    },
    dispose() {
      active = false;
      scope++;
      detach();
      room = null;
      projection = null;
      clearReads();
      done.clear();
      filled.clear();
      failedReads.clear();
    },
  };
}
export type ChatViewport = ReturnType<typeof createChatViewport>;
