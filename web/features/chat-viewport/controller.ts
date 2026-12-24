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
  mentionsReader,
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
/** The ↓ button over the composer (WhatsApp, Gimenes df22340d msg 3639): shown while the reader is away from the
 *  newest message, with the number of messages that came below since they left it (not mentions). */
export type ChatBelow = { show: boolean; count: number; mentions: number };
/** How far from the newest message the reader is "far" (in chat heights): the ↓ button shows with no new message. */
export const FAR_SCREENS = 1;
/** The "N mensagens não lidas" line: over message `id`, `count` messages from there on are not yours. */
export type ChatUnread = { id: number; count: number };
/** Where the "N mensagens não lidas" line lands when a thread opens at its first unread message (px from the top). */
export const UNREAD_TOP = 48;
/** The newest message ids that the account knows, in a room and in a thread of it (state/index.ts `newest`). */
export type NewestKnown = { room: number; thread: number };
/** How long a thread waits for its new messages before it draws the ones that this copy has. */
export const NEWS_WAIT_MS = 4000;
/** This copy of a room lacks messages of the thread's first screen, so what it has is not drawn as if it were all:
 *  - it is behind the account: a message came that this device did not read (the app was closed);
 *  - or it does not go back to what you last read, so your first unread message can be an older one (a room has only the
 *    newest 5 messages of a thread that is not open, `Book.roomWindow`).
 *  `newest` undefined: the room is live, so nothing is newer than its copy. */
export function lacksNews(
  room: Room,
  thread: string,
  readFrom: number | undefined,
  newest?: NewestKnown,
  whole = !!room.complete || !!room.full?.includes(thread),
) {
  const list = room.messages.filter((message) => message.thread === thread);
  if (
    newest &&
    (newest.room > (room.messages.at(-1)?.id ?? 0) ||
      newest.thread > (list.at(-1)?.id ?? 0))
  )
    return true;
  return (
    !whole &&
    readFrom !== undefined &&
    !!list.length &&
    list[0]!.id > readFrom &&
    list.some(
      (message) => message.author !== room.me || message.kind === "agent",
    )
  );
}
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
  /** The top of the "N mensagens não lidas" line, from the chat's top (px). */
  divider?(): number | undefined;
  /** Scrolls to the newest message: smoothly, or at once with reduced motion. `near`: no jump first from far up. */
  end?(near?: boolean): void;
  message(id: number): {
    /** Scrolls the message to the middle of the chat: smoothly, or at once (instant, or reduced motion). */
    reveal(instant?: boolean): void;
    highlight(): void;
    /** Whether the message is already in the middle (or as close as the scroll can bring it). */
    centered(): boolean;
  } | null;
  /** `older`: the "Carregando…" line came into view (or is still in view after a render). `touched`: the person used
   *  the page (a pointer, the wheel, a key). */
  listen(
    scroll: () => void,
    growth: () => void,
    older: () => void,
    touched: () => void,
  ): () => void;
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
  /** The ↓ button's state changed. */
  below?: (state: ChatBelow) => void;
  /** Your read point in a room when it opens (the newest message id you had read): a thread opens at the first
   *  message after it, under "N mensagens não lidas". Undefined: not known, so the thread opens at the newest. */
  readPoint?: (roomId: string, thread?: string) => number | undefined;
  /** The newest messages that the account knows: a saved copy without them is behind. */
  newest?: (roomId: string, thread: string) => NewestKnown;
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
    jumped = false,
    // The newest message when the reader left the bottom: the ↓ button counts the messages after it.
    leftAt: number | null = null,
    // More than FAR_SCREENS chat heights above the newest message.
    far = false,
    shownBelow: ChatBelow = { show: false, count: 0, mentions: 0 },
    // The @ button: mentions of you after this point in the thread on screen, less the ones you saw or jumped to.
    mentionFrom: number | null = null,
    // The room's read point when it opened, and per thread the newest message you saw there since (a thread you
    // left, or the one on screen when the tab went hidden).
    readRoom: string | null = null,
    readFrom: number | undefined = undefined,
    // The first unread message of the thread on screen: the "N mensagens não lidas" line goes over it. It stays while
    // the thread is open.
    divider: number | null = null,
    // The thread opened at its divider and has not put it on screen yet.
    toDivider = false,
    // Nobody scrolled or used the page since the thread opened: messages that this copy of the room lacked can still
    // move the thread to its unread line.
    untouched = false,
    // The thread opened and its live snapshot has not come yet: the unread line may still be found.
    opening = false,
    // The thread opened and this copy lacks some of its new messages (lacksNews): it shows loading rows, and draws once
    // they are here.
    waiting = false,
    hiddenAt: number | null = null,
    // The ↓ button's smooth scroll to the newest message: a growth does not cut it with an instant scroll.
    gliding: unknown = null,
    // The ↓ button was pressed: its glide starts after the render that draws the newest rows.
    glideNext = false;
  const seen = new Map<string, number>(),
    passed = new Set<number>();
  let mentionCache: { list: Message[]; from: number; ids: number[] } | null =
    null;
  /** Your unread mentions in the thread on screen, oldest first. */
  function mentionIds() {
    if (!room) return [];
    mentionFrom ??= messages().at(-1)?.id ?? 0;
    const list = visibleMessages(),
      shown = room;
    if (
      !mentionCache ||
      mentionCache.list !== list ||
      mentionCache.from !== mentionFrom
    )
      mentionCache = {
        list,
        from: mentionFrom,
        ids: list
          .filter(
            (message) =>
              message.id > mentionFrom! && mentionsReader(message, shown),
          )
          .map((message) => message.id),
      };
    return mentionCache.ids.filter((id) => !passed.has(id));
  }
  /** A mention on screen is seen: the @ button stops counting it. */
  function passMentions(ids: number[]) {
    if (!surface?.connected() || !surface.offset) return ids;
    const client = surface.metrics().client;
    return ids.filter((id) => {
      const top = surface!.offset!(id);
      if (top !== undefined && top >= 0 && top < client - 40) {
        passed.add(id);
        return false;
      }
      return true;
    });
  }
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
    unpin();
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
    gliding = null;
    glideNext = false;
  }
  function clearReads(keep?: HistoryRead) {
    for (const [key, value] of reads) {
      if (value === keep) continue;
      if (value.timer !== null) cancel(value.timer);
      if (value.fill) filled.delete(key);
      reads.delete(key);
    }
  }
  /** Back at the newest message: the ↓ button goes and its count starts again. */
  function pin() {
    pinned = true;
    leftAt = null;
    far = false;
  }
  function unpin() {
    if (pinned || leftAt === null) leftAt = messages().at(-1)?.id ?? 0;
    pinned = false;
  }
  const mine = (message: Message) =>
    !!room && message.author === room.me && message.kind !== "agent";
  function report() {
    const below = () =>
      leftAt === null || pinned
        ? 0
        : visibleMessages().filter(
            (message) => message.id > leftAt! && !mine(message),
          ).length;
    let count = below();
    // What the reader has on screen is not below.
    const last =
      count && surface?.connected() ? surface.anchor?.("last")?.id : undefined;
    if (last !== undefined && last > leftAt!) {
      leftAt = last;
      count = below();
    }
    const mentions = passMentions(mentionIds()).length;
    const next = { show: !pinned && (count > 0 || far), count, mentions };
    if (
      next.show === shownBelow.show &&
      next.count === shownBelow.count &&
      next.mentions === shownBelow.mentions
    )
      return;
    shownBelow = next;
    options.below?.(next);
  }
  /** The first message after `point` that is not yours, in the thread on screen. */
  function firstUnread(point: number | undefined) {
    if (point === undefined) return null;
    return (
      visibleMessages().find((message) => message.id > point && !mine(message))
        ?.id ?? null
    );
  }
  /** Your read point in a thread: the room's as it opened, or what you saw of the thread since. */
  const readUpTo = (target: string) =>
    readFrom === undefined
      ? undefined
      : Math.max(
          readFrom,
          seen.get(target) ?? 0,
          (readRoom && options.readPoint?.(readRoom, target)) || 0,
        );
  /** More unread messages than the chat draws (MAX_DRAWN) are not waited for. */
  const lacks = () =>
    !!room &&
    !thread.startsWith("pre:") &&
    messages().length < MAX_DRAWN &&
    lacksNews(
      room,
      thread,
      readUpTo(thread),
      live ? undefined : options.newest?.(room.id, thread),
      complete(),
    );
  /** The thread's unread line is found, and the thread goes to it. */
  function land() {
    const point = readUpTo(thread);
    waiting = false;
    divider = firstUnread(point);
    openAtDivider();
    mentionFrom = point ?? messages().at(-1)?.id ?? 0;
  }
  /** The thread opens at its first unread message: the window draws from a little before it. */
  function openAtDivider() {
    if (divider === null) return;
    const all = visibleMessages(),
      // The line goes over the oldest one that the chat can draw, when the first unread message is before it.
      oldest = Math.max(0, all.length - MAX_DRAWN + 3);
    let index = all.findIndex((message) => message.id === divider);
    if (index < 0) return;
    if (index < oldest)
      divider =
        all.slice((index = oldest)).find((message) => !mine(message))?.id ??
        divider;
    count = Math.min(MAX_DRAWN, Math.max(count, all.length - index + 3));
    toDivider = true;
  }
  /** Older messages came to a thread that is still as it opened: its first unread message can be one of them (a room
   *  has only the newest messages of a thread that is not open). False when the thread does not go back to its unread
   *  line: the reader moved, or the line is farther up than the chat draws. */
  function returnToDivider() {
    if (!untouched || divider === null) return false;
    const first = firstUnread(readUpTo(thread)) ?? divider,
      all = visibleMessages(),
      index = all.findIndex((message) => message.id === first);
    if (index < 0 || all.length - index + 3 > MAX_DRAWN) return false;
    divider = first;
    openAtDivider();
    return true;
  }
  /** How many messages are over the unread line. */
  const overDivider = () =>
    divider === null
      ? 0
      : visibleMessages().findIndex((message) => message.id === divider);
  /** The unread line: its first message and how many messages from there are not yours. */
  function unreadLine(all: Message[]): ChatUnread | null {
    if (divider === null) return null;
    const index = all.findIndex((message) => message.id === divider);
    if (index < 0) return null;
    return {
      id: divider,
      count: all.slice(index).filter((message) => !mine(message)).length,
    };
  }
  /** The ↓ button's smooth scroll to the newest message. A growth or a render meanwhile does not cut it. */
  function glide(target: ChatSurface) {
    glideNext = false;
    if (!current() || surface !== target || !target.connected() || !target.end)
      return;
    if (gliding !== null) cancel(gliding);
    gliding = later(() => {
      gliding = null;
      bottom();
    }, JUMP_SETTLE_MS);
    target.end();
  }
  function bottom() {
    if (!current() || !surface?.connected() || !pinned) return;
    // The chat grew under the ↓ button's glide (the newest rows draw in): the glide aims at the new end, not a jump.
    if (gliding !== null) {
      const value = surface.metrics();
      if (value.height - value.top - value.client > 1 && surface.end)
        surface.end(true);
      return;
    }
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
      const ticket = scope,
        held = waiting;
      reads.delete(selected);
      failedReads.add(selected);
      pending = null;
      clearTimer();
      if (held) land();
      options.notice("offline");
      if (owns(ticket)) later(() => options.render(held ? false : "stay"), 0);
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
    unpin();
    toDivider = false;
    untouched = false;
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
  /** A message on screen, lit: a quote, a search hit, a #m link, the @ button. A room or a thread that opens (also from
   *  a notification) does not come here: it opens at what you last read (sync, openAtDivider), as in WhatsApp
   *  (Gimenes df22340d msg 3648). */
  function go(id: number, requested?: string) {
    if (!current() || !room || !Number.isSafeInteger(id) || id <= 0) return;
    // The chat goes to this message: it does not land on the unread line, which stays drawn.
    if (waiting) land();
    toDivider = false;
    untouched = false;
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
        if (jumped) unpin();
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
      // The thread you leave: what you saw there is read (a later open of it starts after it).
      if (room && changed && room.id === next.id) {
        const last = messages().at(-1)?.id;
        // Loading rows showed you nothing.
        if (last !== undefined && !waiting)
          seen.set(thread, Math.max(seen.get(thread) ?? 0, last));
      }
      if (room?.id !== next.id) {
        if (readRoom !== next.id) {
          readRoom = next.id;
          readFrom = options.readPoint?.(next.id);
          seen.clear();
        }
      }
      if (changed || fresh) {
        scope++;
        detach();
        if (changed) {
          count = size();
          pin();
          windowEnd = null;
          jumped = false;
          divider = null;
          toDivider = false;
          untouched = true;
          hiddenAt = null;
          opening = true;
          mentionFrom = null;
          passed.clear();
          mentionCache = null;
        }
      }
      if (changed || fresh) clearReads(keepRead);
      if (newConnection) startedHistory = false;
      // A reader above the end keeps the first row: messages that come after the window's rows would push it out.
      if (!changed && !pinned && windowEnd === null) {
        const all = visibleMessages();
        historyStart ??= all[range(all).start]?.id;
      }
      const held = !changed && waiting;
      const over = changed || fresh || !untouched ? null : overDivider();
      if (newConnection || fresh) {
        done.clear();
        filled.clear();
        failedReads.clear();
      }
      room = next;
      thread = selected;
      projection = null;
      // A late page can fill gaps inside the window. Keep its first row without counting the whole page again.
      if (historyStart !== undefined && !changed) {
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
      // Also a page that `older` does not take (asked with a cursor from before the room was read again).
      if (over !== null && overDivider() > over) returnToDivider();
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
      // Where the unread line goes: found on the first snapshot of the thread that has its messages (the copy from
      // IndexedDB may not have them yet; the live one does), and kept while the thread is open. The live one can have
      // unread messages that the copy lacked: a thread that is still as it opened goes to its line again.
      const opens =
        opening &&
        (changed || fresh) &&
        (divider === null ? pinned : untouched) &&
        !jump &&
        !pending;
      if (authoritative) opening = false;
      connectionGeneration = generation;
      live = authoritative;
      // A list that is on screen already does not give way to loading rows: only an open waits.
      waiting = (changed || waiting) && lacks();
      if (waiting) {
        if (changed || fresh)
          later(() => {
            if (!waiting) return;
            land();
            options.render(false);
          }, NEWS_WAIT_MS);
      } else if (opens || held) land();
      // detach() above dropped the search; later() runs only while this scope still owns the viewport.
      if (searching !== null) later(() => go(searching), 0);
      return changed;
    },
    selection(): {
      list: Message[];
      previous: Message | undefined;
      more: boolean;
      unread: ChatUnread | null;
      waits?: boolean;
    } {
      if (!current() || !room || thread.startsWith("pre:"))
        return { list: [], previous: undefined, more: false, unread: null };
      if (waiting)
        return {
          list: [],
          previous: undefined,
          more: false,
          unread: null,
          waits: true,
        };
      const all = visibleMessages(),
        { start, end } = range(all),
        list = all.slice(start, end);
      return {
        list,
        previous: all[start - 1],
        more:
          start > 0 ||
          ((!!all.length || failedReads.has(thread)) && !complete()),
        unread: unreadLine(all),
      };
    },
    ensureFilled() {
      if (
        current() &&
        room &&
        live &&
        (waiting ||
          (visibleMessages().length < CHAT_WINDOW && !filled.has(thread))) &&
        !complete() &&
        !reads.has(thread)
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
      if (waiting) {
        // The page can still end after your first unread message. One that brought nothing older ends the wait.
        if (lacks() && messages()[0]?.id !== read?.before) return pull(true);
        land();
        options.render(false);
        return;
      }
      const ticket = scope,
        search = pending;
      // A search for a message draws nothing while it pages back: once found, the jump draws the window around it.
      if (!search) {
        const sliding =
          !returnToDivider() && extendOlder(event.messages.length);
        // The first fill keeps a reader at the end there, and does not take one who is above it to the end.
        options.render(
          read?.fill && pinned ? false : sliding ? "anchor" : true,
        );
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
          // Not the chat's own scroll: that one ends at `lastTop`, or follows the end.
          if (Math.abs(value.top - lastTop) > 2 && !(pinned && atBottom))
            untouched = false;
          if (atBottom && jumped && windowEnd !== null && newer()) {
            lastTop = next.metrics().top;
            return;
          }
          if (atBottom) pin();
          else if (value.top < lastTop - 2) {
            // The reader scrolls up: the chat does not land on the unread line any more.
            unpin();
            freezeWindow();
            toDivider = false;
          }
          far =
            !pinned &&
            value.height - value.top - value.client >
              value.client * FAR_SCREENS;
          lastTop = value.top;
          if (pinned && !wasPinned && windowEnd !== null) {
            // Back at the newest message: the rows that the reader drew above go (a window that fills the chat stays).
            windowEnd = null;
            count = Math.min(count, CHAT_WINDOW);
            options.render();
            report();
            return;
          }
          report();
        },
        () => {
          if (owns(ticket) && surface === next) bottom();
        },
        // The older line is in view (Gimenes #6078): load the next step. A jump owns the position until it ends.
        () => {
          if (owns(ticket) && surface === next && next.connected() && !jump)
            loadOlder(true);
        },
        () => {
          if (owns(ticket) && surface === next) untouched = false;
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
        // A reader at the end stays at the end. This runs after growth() followed a row that opened in this render (the
        // "seen" faces): the old top left that row under the fold, and with the pointer on the chat no resize follows it.
        if (!jump && gliding === null) {
          if (pinned && before.height - before.top - before.client < 2)
            bottom();
          else ownedSurface.top(before.top);
        }
      } else if (keep)
        ownedSurface.top(
          before.top + ownedSurface.metrics().height - before.height,
        );
      else if (!jump) {
        windowEnd = null;
        jumped = false;
        pin();
        bottom();
      }
      // A thread with unread messages opens with its unread line near the top, not at the newest message.
      if (toDivider && !jump) {
        const offset = ownedSurface.divider?.();
        if (offset !== undefined) {
          toDivider = false;
          const value = ownedSurface.metrics();
          ownedSurface.top(value.top + offset - UNREAD_TOP);
          const after = ownedSurface.metrics();
          if (after.height - after.top - after.client >= 80) {
            unpin();
            // The ↓ button counts the unread messages under the fold (report).
            leftAt = (divider ?? 1) - 1;
            far =
              after.height - after.top - after.client >
              after.client * FAR_SCREENS;
          }
        }
      }
      if (owns(ticket) && surface === ownedSurface) {
        const value = ownedSurface.metrics();
        lastTop = value.top;
      }
      if (glideNext) glide(ownedSurface);
      report();
    },
    pinned: () => pinned,
    /** The read point that `target` would open after now: its unread line goes over the first message after it. */
    opensAfter: readUpTo,
    /** The number that the "N mensagens não lidas" line of `thread` shows if it opens now: its messages after your read
     *  point (the room's as it opened, or what you saw of the thread since), not yours. 0 when the room does not say
     *  that the thread has news for you (`Room.unread`) or the read point is not known. A thread card's "N novas". */
    unreadIn(shown: Room, target: string) {
      if (
        shown.id !== readRoom ||
        readFrom === undefined ||
        !shown.unread?.includes(target)
      )
        return 0;
      const point = Math.max(readFrom, seen.get(target) ?? 0),
        replies =
          projection?.shown === shown
            ? projection.replies
            : replyIndex(shown.messages);
      return threadBody(
        shown,
        visibleChatMessages(shown, target),
        replies,
      ).filter(
        (message) =>
          message.id > point &&
          !(message.author === shown.me && message.kind !== "agent"),
      ).length;
    },
    /** Explicit own-send/latest/force-bottom intent. Incoming peer messages do
     * not advance an unpinned window or grow its count. */
    followLatest() {
      if (current()) {
        endJump();
        // From a scrolled-back or jumped window to the newest message: the rows drawn above go.
        if (!pinned) count = Math.min(count, CHAT_WINDOW);
        windowEnd = null;
        jumped = false;
        // A thread that just opened draws with this intent too: it still lands on its unread line. From away (your
        // own message, "latest"), the newest wins.
        if (!pinned) toDivider = false;
        pin();
      }
    },
    /** The ↓ button: to the newest message (smoothly, at once with reduced motion), and the chat follows it again. */
    latest() {
      if (!current() || !surface?.connected()) return;
      const target = surface;
      endJump();
      if (!pinned) count = Math.min(count, CHAT_WINDOW);
      windowEnd = null;
      jumped = false;
      toDivider = false;
      untouched = false;
      pin();
      // The newest rows draw where the reader is, then the chat scrolls down to them: the glide starts once that
      // render has landed (afterRender). Started here, the render's own scrollTop write cut it into one jump
      // (Gimenes df22340d msg 3686). If no render lands, it starts on its own a moment later.
      if (!target.end) {
        options.render("stay");
        bottom();
        report();
        return;
      }
      glideNext = true;
      options.render("stay");
      if (glideNext)
        later(() => {
          if (glideNext) glide(target);
        }, 50);
      report();
    },
    /** The @ button: to your next unread mention, lit, as in WhatsApp. */
    nextMention() {
      const id = mentionIds()[0];
      if (id === undefined || !current()) return;
      passed.add(id);
      go(id);
      report();
    },
    /** The tab was hidden, then shown: what came while it was hidden goes under the unread line. */
    visibility(visible: boolean) {
      if (!current()) return;
      if (!visible) {
        hiddenAt = messages().at(-1)?.id ?? null;
        return;
      }
      const since = hiddenAt;
      hiddenAt = null;
      if (since === null || divider !== null) return;
      divider = firstUnread(since);
      untouched = false;
      if (divider !== null) options.render("stay");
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
      pin();
      divider = null;
      toDivider = false;
      untouched = false;
      waiting = false;
      readRoom = null;
      seen.clear();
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
