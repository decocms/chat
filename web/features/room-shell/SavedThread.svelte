<script lang="ts">
  import { tick, untrack } from "svelte";
  import Chat from "../chat/Chat.svelte";
  import { UNREAD_TOP } from "../chat-viewport/controller";
  import { chatDateTime, chatTime } from "../chat/time";
  import { personName, personVersion } from "../home/model";
  import { roomAvatarVersion, roomName } from "../room-scope/model";
  import { rowAgo } from "../room-sidebar/inbox";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { BrowserApplicationServices } from "../application/browser";
  import type { SavedThread } from "./savedThread";
  /** A thread's saved messages in the loading screen of its room (savedThread.ts), drawn by the room's own chat at the
   *  place where the room will open, so nothing moves when it lands. To look at only: it is inert, and it does not
   *  scroll, because the room would then open at another place. */
  let {
    saved: given,
    services,
  }: { saved: SavedThread; services: BrowserApplicationServices } = $props();
  /** A refused room takes them away while this chat is still drawn: until it is gone, it reads the last ones. */
  let last = untrack(() => given);
  const saved = $derived((last = given ?? last));
  const personal = untrack(() => services.personal.state);
  const t = (text: string, vars?: Record<string, string | number>) =>
    services.t(text, vars);
  const locale = $derived(services.locale);
  const vb: ChatBridge = $derived({
    t,
    name: (email) =>
      saved.kept
        ? roomName(saved.room, $personal.me ?? null, email)
        : personName($personal.me, email),
    locale,
    avatarVersion: (email) =>
      saved.kept
        ? roomAvatarVersion(saved.room, $personal.me ?? null, email)
        : personVersion($personal.me, email),
    ago: (ts) => rowAgo(ts, Date.now(), t("agora")),
    hhmm: (ts) => chatTime(locale, ts),
    dateTime: (ts) => chatDateTime(locale, ts),
    waiting: () => false,
  });
  const none = () => {};
  /** A larger difference is another place in the thread, not a line of faces: it is not animated. */
  const MAX_GLIDE = 96;
  const actions: ChatActions = {
    request: () => Promise.resolve({ ok: false, error: "disconnected" }),
    draftReply: none,
    reply: none,
    navigate: none,
    openFile: none,
  };
  /** The rows drawn: a phone shows about ten. More come only while they do not fill it. The page slides only after they
   *  are drawn, so a room that is on this phone starts with fewer. */
  const STEP = untrack(() => (given.kept ? 4 : 12));
  let count = $state(untrack(() => (given.kept ? firstRows(given) : STEP)));
  /** About how many rows fill the chat: a guess from their text, so the first draw is most often the only one. */
  function firstRows({ list, unread }: SavedThread) {
    const LINE = 24,
      LETTERS = 38,
      // Some rows are above the unread line, out of view.
      over = unread ? list.findIndex((message) => message.id === unread.id) : 0,
      rows = unread ? list.slice(over) : [...list].reverse();
    let height = 0,
      n = 0;
    while (n < rows.length && height < innerHeight - 200)
      height += (rows[n++]!.text ?? "")
        .split("\n")
        .reduce(
          (sum, line) =>
            sum + LINE * Math.max(1, Math.ceil(line.length / LETTERS)),
          0,
        );
    return Math.max(1, over) + n;
  }
  const start = $derived(
      saved.unread ? 0 : Math.max(0, saved.list.length - count),
    ),
    list = $derived(saved.list.slice(start, saved.unread ? count : undefined));
  /** The end, or the unread line, as the room's viewport puts it; again when an image changes a height. */
  function land(node: HTMLElement) {
    let mark: { id: string; top: number } | null = null;
    const place = () => {
      node.scrollTop = node.scrollHeight;
      const top = node.getBoundingClientRect().top,
        line = node.querySelector<HTMLElement>("[data-unread-divider]");
      if (line)
        node.scrollTop += line.getBoundingClientRect().top - top - UNREAD_TOP;
      const rows = [...node.querySelectorAll<HTMLElement>("[data-chat-row]")],
        first = rows.findIndex(
          (row) => row.getBoundingClientRect().bottom > top,
        ),
        shown = first < 0 ? undefined : (rows[first + 1] ?? rows[first]);
      const box = node.getBoundingClientRect(),
        full = saved.unread
          ? (rows.at(-1)?.getBoundingClientRect().bottom ?? 0) > box.bottom
          : (rows[0]?.getBoundingClientRect().top ?? 0) < box.top;
      if (!full && count < saved.list.length) {
        count += STEP;
        void tick().then(() => node.isConnected && place());
      }
      mark = shown
        ? { id: shown.dataset.chatRow!, top: shown.getBoundingClientRect().top }
        : null;
      // The room's first frame draws at least these rows: none of them goes and comes back.
      services.savedThread.shown = {
        roomId: saved.room.id,
        thread: saved.thread,
        rows: first < 0 ? 0 : saved.list.length - start - first,
      };
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return {
      destroy() {
        observer.disconnect();
        const from = mark;
        if (from) void tick().then(() => settle(from));
      },
    };
  }
  /** The room is here. It knows who has read the thread, and the saved messages do not: their faces can take a line, so
   *  the messages glide by it and do not jump. */
  function settle(from: { id: string; top: number }) {
    const chat = document.querySelector<HTMLElement>("[data-room-chat]");
    if (!chat || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // After the room's own observer, which puts the scroll in its place, and before the first paint.
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      const row = chat.querySelector(
          `[data-chat-row="${CSS.escape(from.id)}"]`,
        ),
        by = row ? from.top - row.getBoundingClientRect().top : 0;
      if (Math.abs(by) >= 1 && Math.abs(by) <= MAX_GLIDE)
        chat.firstElementChild?.animate(
          [{ transform: `translateY(${by}px)` }, { transform: "none" }],
          { duration: 180, easing: "ease-out" },
        );
    });
    observer.observe(chat);
  }
</script>

{#if !saved.kept}<p role="status" class="sr-only">{t("Carregando…")}</p>{/if}
<!-- The chat's cell (RoomLayoutFrame, data-room-chat): the same column and gutters. -->
<div
  use:land
  inert
  data-saved-thread
  class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-4"
>
  <Chat
    room={saved.room}
    thread={saved.thread}
    {list}
    previous={saved.list[start - 1] ?? saved.previous}
    unread={saved.unread}
    more={saved.more || start > 0}
    origin={saved.kept?.origin}
    replyCount={saved.kept?.replyCount}
    {vb}
    {actions}
    onloadolder={none}
    live={false}
    rum={false}
  />
</div>
