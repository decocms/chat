<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  // The Inbox's list (Gimenes, Inbox v3): one row per thread that is for you, across your rooms, in the DM list's row
  // (InboxRow, the same height, avatar and type): who spoke last with the room's tile in the corner, the title and
  // the time, then "room · Name: preview" and the red number. Open threads only, newest first (Gimenes: no done
  // section). The next page loads when the list's foot comes into view (`onmore`). A click opens it (reading it, as
  // in the room: threadInbox.ts); a right-click, a long press or Shift+F10 opens the room's thread menu (`onmenu`).
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { untrack } from "svelte";
  import { inboxDiff } from "../room-sidebar/inbox";
  import { createFlipList } from "../../lib/components/flipList";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { BadgeCopy } from "../waits/badge";
  import type { ConversaRoom, ThreadInboxRow } from "./threadInbox";
  import type { OpenRoomMenu } from "../app-navigation/roomMenuTrigger";
  let {
    rows,
    me,
    loading = false,
    selected = null,
    t,
    ago,
    name,
    avatarVersion,
    onopen,
    empty,
    more = false,
    onmore,
    roomIcon = () => null,
    lang = "pt",
    rooms = [],
    roomHref = (id) => `/b/${id}`,
    onroom,
    onmenu,
    menuKey = null,
  }: {
    rows: readonly ThreadInboxRow[];
    /** Your email: your own last line reads "✓✓ Você:". */
    me: string;
    loading?: boolean;
    /** The row open beside the list (its key). */
    selected?: string | null;
    t: BadgeCopy &
      ((pt: string, vars?: Record<string, string | number>) => string);
    ago: (ts: number) => string;
    name: (email: string) => string;
    avatarVersion: (email: string) => number | null | undefined;
    onopen: (row: ThreadInboxRow, event: MouseEvent) => void;
    /** The text when there is no row. */
    empty: string;
    /** More rows wait on the server: the foot of the list asks for them (onmore). */
    more?: boolean;
    onmore?: () => void;
    /** A room's icon (its tile in the row's corner), by id; null: the marble its name draws. */
    roomIcon?: (bookId: string) => string | null;
    lang?: "pt" | "en";
    /** The smart Inbox's Conversas (flag smart_inbox): rooms among the threads, by time. A click opens the room. */
    rooms?: readonly ConversaRoom[];
    roomHref?: (id: string) => string;
    onroom?: (room: ConversaRoom, event: MouseEvent) => void;
    /** A thread row's menu (ThreadMenu, drawn by the list's owner, as in a room's sidebar): the opener of one row. */
    onmenu?: (row: ThreadInboxRow) => OpenRoomMenu;
    /** The row whose menu is open (its key). */
    menuKey?: string | null;
  } = $props();
  /** Who spoke last in the thread (its avatar): an agent, a person, else whoever opened it. */
  const lastSpeaker = (
    item: ThreadInboxRow["item"],
  ):
    | { kind: "agent"; via: string | undefined }
    | { kind: "person"; email: string | undefined } => {
    const last = item.last;
    if (last?.kind === "agent")
      return { kind: "agent", via: last.via ?? undefined };
    if (last) return { kind: "person", email: last.author };
    return item.creator_agent
      ? { kind: "agent", via: item.creator_agent.via ?? undefined }
      : { kind: "person", email: item.creator ?? undefined };
  };
  const open = $derived(rows.filter((row) => !row.done));
  // A row that leaves (its thread marked done) goes out as the room sidebar's rows do (InboxList): the grid row to 0
  // and a fade, 200 ms, in its place; then it is gone. The rows under it close up with the collapse; a row that
  // moves (a new message took it to the top) slides there (flipList.ts). prefers-reduced-motion: it goes at once.
  const LEAVE_MS = 200;
  const reduced = () =>
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  // `closing`: false on the frame it is drawn again (full height), true from the next frame (collapsing), so the
  // transition runs whether the row kept its element or got a new one.
  let leaving = $state(
    new Map<string, { row: ThreadInboxRow; index: number; closing: boolean }>(),
  );
  let drawn: ThreadInboxRow[] | null = null;
  // Before the DOM updates ($effect.pre): the row that left is still drawn in the same update, now collapsing, so
  // its element is kept and its grid rows and opacity transition (after the update it would be a new element).
  $effect.pre(() => {
    const now = open;
    if (loading) return;
    untrack(() => {
      const before = drawn;
      drawn = now;
      if (!before || reduced()) return;
      const { left } = inboxDiff(
        before.map((row) => row.key),
        now.map((row) => row.key),
      );
      if (!left.length) return;
      const next = new Map(leaving);
      for (const key of left) {
        const index = before.findIndex((row) => row.key === key);
        if (index < 0) continue;
        next.set(key, { row: before[index]!, index, closing: false });
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const entry = leaving.get(key);
            if (!entry) return;
            const after = new Map(leaving);
            after.set(key, { ...entry, closing: true });
            leaving = after;
          }),
        );
        setTimeout(() => {
          const after = new Map(leaving);
          after.delete(key);
          leaving = after;
        }, LEAVE_MS + 50);
      }
      leaving = next;
    });
  });
  const shown = $derived.by(() => {
    const out = open.filter((row) => !leaving.has(row.key));
    for (const { row, index } of [...leaving.values()].sort(
      (a, b) => a.index - b.index,
    ))
      out.splice(Math.min(index, out.length), 0, row);
    return out;
  });
  // Conversas: the rooms go among the threads, the latest first (a leaving row keeps its time, so its place).
  type Line =
    | { kind: "thread"; key: string; row: ThreadInboxRow }
    | { kind: "room"; key: string; room: ConversaRoom };
  const lines = $derived.by((): Line[] => {
    const threads = shown.map((row): Line => ({
      kind: "thread",
      key: row.key,
      row,
    }));
    if (!rooms.length) return threads;
    const time = (line: Line) =>
      line.kind === "thread" ? line.row.item.ts : line.room.ts;
    return [
      ...threads,
      ...rooms.map((room): Line => ({ kind: "room", key: room.key, room })),
    ].sort((a, b) => time(b) - time(a));
  });
  let list = $state<HTMLElement | null>(null);
  const order = $derived(lines.map((line) => line.key).join());
  const flip = createFlipList(() =>
    list
      ? list.querySelectorAll<HTMLElement>(":scope > [data-thread-inbox-wrap]")
      : [],
  );
  $effect.pre(() => {
    void order;
    untrack(flip.measure);
  });
  $effect(() => {
    void order;
    untrack(flip.play);
  });
  /** Calls onmore when the node scrolls into view (or near it), and again each time it comes back. */
  function nearEnd(node: HTMLElement, ask: (() => void) | undefined) {
    let current = ask;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) current?.();
      },
      { rootMargin: "0px 0px 240px 0px" },
    );
    observer.observe(node);
    return {
      update(next: (() => void) | undefined) {
        current = next;
      },
      destroy() {
        observer.disconnect();
      },
    };
  }
  // Why a thread is here, in the mock's words (the server only adds reasons: an unknown one is left out).
  const whyLabel = (why: string) =>
    why === "need"
      ? t("Espera você")
      : why === "mentioned"
        ? t("Você foi marcado")
        : why === "wrote"
          ? t("Você abriu ou escreveu")
          : why === "agent"
            ? t("Seu agent falou")
            : "";
  const tip = (row: ThreadInboxRow) => [
    row.item.title,
    t("Por que está aqui: {why}", {
      why: row.item.why.map(whyLabel).filter(Boolean).join(", "),
    }),
  ];
  const preview = (row: ThreadInboxRow) => {
    const last = row.item.last;
    if (!last) return null;
    const agent = last.kind === "agent";
    return {
      text: last.text,
      who:
        last.author === me && !agent
          ? { kind: "you" as const }
          : agent
            ? {
                kind: "agent" as const,
                name: last.name || "agent",
                via: last.via ?? undefined,
              }
            : {
                kind: "person" as const,
                name: last.author_name || name(last.author),
              },
    };
  };
</script>

{#if loading && !rows.length}<div
    data-thread-inbox-loading
    role="status"
    aria-label={t("Carregando…")}
    class="grid gap-px"
  >
    {#each [0, 1, 2, 3] as index (index)}<div
        class="grid grid-cols-[32px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 px-3 py-2.5"
      >
        <Skeleton class="size-8 rounded-full" />
        <Skeleton class="h-3.5 w-2/5 self-center" />
        <Skeleton
          class={cn("col-start-2 h-3", index % 2 ? "w-3/4" : "w-11/12")}
        />
      </div>{/each}
  </div>{:else if !lines.length}<p
    data-thread-inbox-empty
    role="status"
    class="m-0 px-4 py-10 text-center text-sm text-muted-foreground"
  >
    {empty}
  </p>{:else}<div
    data-thread-inbox
    bind:this={list}
    class="flex min-w-0 flex-col"
  >
    {#each lines as entry (entry.key)}{@const out =
        leaving.get(entry.key)?.closing ?? false}
      <div
        data-thread-inbox-wrap={entry.key}
        data-leaving={leaving.has(entry.key) || undefined}
        class={cn(
          "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          out
            ? "pointer-events-none grid-rows-[0fr] opacity-0"
            : "grid-rows-[1fr] opacity-100",
        )}
      >
        <div class="min-h-0 overflow-hidden">
          {#if entry.kind === "thread"}{@render line(
              entry.row,
            )}{:else}{@render roomLine(entry.room)}{/if}
        </div>
      </div>{/each}
    {#if more && onmore}<div
        data-thread-inbox-more
        use:nearEnd={onmore}
        role="status"
        aria-label={t("Carregando…")}
        class="grid grid-cols-[32px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 px-3 py-2.5"
      >
        <Skeleton class="size-8 rounded-full" />
        <Skeleton class="h-3.5 w-2/5 self-center" />
        <Skeleton class="col-start-2 h-3 w-3/4" />
      </div>{/if}
  </div>{/if}

{#snippet line(row: ThreadInboxRow)}{@const item = row.item}{@const speaker =
    lastSpeaker(item)}<InboxRow
    data-thread-inbox-row={row.key}
    data-inbox-open=""
    data-done={row.done ? "" : undefined}
    selected={selected === row.key}
    title={item.title}
    place={item.room}
    time={item.ts ? ago(item.ts) : null}
    strong={row.strong}
    muted={row.done}
    done={row.done}
    preview={preview(row)}
    badge={row.badge}
    {t}
    tip={tip(row)}
    labels={{ you: t("Você") }}
    onopen={(event) => onopen(row, event)}
    menu={row.done ? undefined : onmenu?.(row)}
    menuOpen={menuKey === row.key}
  >
    {#snippet avatar()}<!-- Who spoke last (an agent: its mark), with the room's tile in the corner, as the rail draws
        it. The DM list's avatar size (32px). --><span
        data-inbox-speaker={speaker.kind}
        class="relative block size-8 max-md:size-10"
        >{#if speaker.kind === "agent"}<Avatar
            subject={{ kind: "agent", via: speaker.via }}
            size="base"
            tint
            class="size-8 text-base max-md:size-10 max-md:text-lg"
          />{:else}<Avatar
            subject={{
              kind: "person",
              email: speaker.email,
              version: speaker.email
                ? (avatarVersion(speaker.email) ?? undefined)
                : undefined,
            }}
            size="xs"
            class="size-8 max-md:size-10"
          />{/if}<RoomAvatar
          title={item.room}
          icon={roomIcon(item.book_id)}
          {lang}
          size="2xs"
          class="absolute -right-1 -bottom-1 rounded-sm ring-2 ring-sidebar max-md:ring-background"
        /></span
      >{/snippet}
  </InboxRow>{/snippet}

{#snippet roomLine(room: ConversaRoom)}<InboxRow
    data-thread-inbox-row={room.key}
    data-conversa-room={room.id}
    href={roomHref(room.id)}
    selected={selected === room.key}
    title={room.title}
    time={room.ts ? ago(room.ts) : null}
    strong={room.strong}
    preview={room.preview ? { text: room.preview, who: null } : null}
    badge={room.badge}
    {t}
    labels={{ you: t("Você") }}
    onopen={(event) => onroom?.(room, event)}
  >
    {#snippet avatar()}<!-- A room: its own icon only (the mock's main rooms), the DM list's size (32px). --><RoomAvatar
        title={room.title}
        icon={room.icon}
        {lang}
        size="sm"
        surface="sidebar"
        busy={room.busy}
      />{/snippet}
  </InboxRow>{/snippet}
