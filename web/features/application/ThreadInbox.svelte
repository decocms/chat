<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  // The Inbox's list (Gimenes, Inbox v3): one row per thread that is for you, across your rooms, in the DM list's row
  // (InboxRow, the same height, avatar and type): who spoke last with the room's tile in the corner, the title and
  // the time, then "room · Name: preview" and the red number. Open threads only (Gimenes: no done section), in two
  // parts (Viktor): "Esperam por você", what asks something of you (threadInbox.ts inboxAsk: the most urgent first),
  // each row with its reason, the request's words, its priority and the next action; then "Só acompanhando", the
  // threads where you wrote, were mentioned or your agent spoke, newest first. An agent's line names whose agent it
  // is ("Claude de Ana: … você …": that "você" is Ana). The next page loads when the list's foot comes into view
  // (`onmore`). A click opens it at the message that asks you (reading it, as in the room: threadInbox.ts
  // inboxTarget); a right-click, a long press or Shift+F10 opens the room's thread menu (`onmenu`).
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { untrack } from "svelte";
  import { inboxDiff } from "../room-sidebar/inbox";
  import { createFlipList } from "../../lib/components/flipList";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { BadgeCopy } from "../waits/badge";
  import {
    inboxSections,
    type ConversaRoom,
    type InboxAsk,
    type ThreadInboxRow,
  } from "./threadInbox";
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
    /** The smart Inbox's Conversas: rooms among the threads, by time. A click opens the room. */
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
  // Two parts: what waits on you on top, then what you only follow. Conversas: the rooms go among the threads you
  // follow, the latest first (a leaving row keeps its time, so its place).
  type Line =
    | { kind: "thread"; key: string; row: ThreadInboxRow }
    | { kind: "room"; key: string; room: ConversaRoom };
  const parts = $derived.by(() => {
    const { waiting, following } = inboxSections(shown);
    const thread = (row: ThreadInboxRow): Line => ({
      kind: "thread",
      key: row.key,
      row,
    });
    const time = (line: Line) =>
      line.kind === "thread" ? line.row.item.ts : line.room.ts;
    return {
      waiting: waiting.map(thread),
      following: rooms.length
        ? [
            ...following.map(thread),
            ...rooms.map((room): Line => ({
              kind: "room",
              key: room.key,
              room,
            })),
          ].sort((a, b) => time(b) - time(a))
        : following.map(thread),
    };
  });
  const lines = $derived([...parts.waiting, ...parts.following]);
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
  // Why a thread you only follow is here, in the mock's words (the server only adds reasons: an unknown one is left
  // out). "need" is not one: a thread that waits on you now has its ask, and an old "need" (it only grows) says
  // nothing about now.
  const whyLabel = (why: string) =>
    why === "mentioned"
      ? t("Você foi marcado")
      : why === "wrote"
        ? t("Você abriu ou escreveu")
        : why === "agent"
          ? t("Seu agent falou")
          : "";
  /** Who asks, by name: the wait's, else the address book's. */
  const asker = (ask: InboxAsk) =>
    ask.from ? ask.from.name || name(ask.from.email) : null;
  const priorityView = (priority: InboxAsk["priority"]) =>
    priority === "high"
      ? { id: priority, label: t("Alta"), tone: "destructive" as const }
      : priority === "medium"
        ? { id: priority, label: t("Média"), tone: "warning" as const }
        : { id: priority, label: t("Baixa"), tone: "muted" as const };
  /** A row that waits on you, in words: its priority, why (who asks what), the request, and what you do next. */
  function askView(ask: InboxAsk) {
    const who = asker(ask);
    const [reason, next] =
      ask.kind === "blocked"
        ? [
            t("Seu agent está parado no terminal"),
            t("Responder ao agent no terminal"),
          ]
        : ask.kind === "question"
          ? [t("Seu agent pergunta"), t("Responder ao agent")]
          : ask.kind === "ask"
            ? who
              ? [
                  t("{name} pede algo a você", { name: who }),
                  t("Responder a {name}", { name: who }),
                ]
              : [t("Pedem algo a você"), t("Responder")]
            : ask.kind === "review"
              ? [t("Sua tarefa está em revisão"), t("Revisar a tarefa")]
              : ask.kind === "stale"
                ? [t("Parada há 3 dias"), t("Decidir o próximo passo")]
                : [t("Pronta pra fechar"), t("Marcar como feita")];
    return {
      priority: priorityView(ask.priority),
      reason,
      text: ask.text,
      next: ask.more ? `${next} · ${t("e mais {n}", { n: ask.more })}` : next,
      nextLabel: t("Próxima ação"),
    };
  }
  const tip = (row: ThreadInboxRow) => {
    if (row.ask) {
      const view = askView(row.ask);
      return [
        row.item.title,
        `${t("Prioridade {level}", { level: view.priority.label })} · ${view.reason}`,
        `${view.nextLabel}: ${view.next}`,
      ];
    }
    const why = row.item.why.map(whyLabel).filter(Boolean);
    return [
      row.item.title,
      t("Por que está aqui: {why}", {
        why: why.length ? why.join(", ") : t("você acompanha esta thread"),
      }),
    ];
  };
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
                // Someone else's agent says whose it is: its "você" is its own human, not you (a weekly report
                // by a colleague's agent read as waiting on you).
                name:
                  last.author && last.author !== me && last.author !== "ai"
                    ? t("{agent} de {name}", {
                        agent: last.name || "agent",
                        name: last.author_name || name(last.author),
                      })
                    : last.name || "agent",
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
    <!-- The parts' headings are not rows: j/k and the flip only see [data-thread-inbox-wrap]. -->
    <h3
      data-inbox-section="waiting"
      class="m-0 flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs font-semibold text-foreground"
    >
      {t("Esperam por você")}{#if parts.waiting.length}<span
          class="font-normal text-muted-foreground tabular-nums"
          >{parts.waiting.length}</span
        >{/if}
    </h3>
    {#if !parts.waiting.length}<p
        data-inbox-waiting-empty
        class="m-0 px-3 pb-2 text-xs text-muted-foreground"
      >
        {t("Nada espera por você agora.")}
      </p>
      {#if parts.following.length}{@render followingHead()}{/if}{/if}
    {#each lines as entry, index (entry.key)}{@const out =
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
      </div>
      {#if index === parts.waiting.length - 1 && parts.following.length}{@render followingHead()}{/if}{/each}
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

{#snippet followingHead()}<h3
    data-inbox-section="following"
    class="m-0 flex items-center gap-1.5 px-3 pt-3 pb-1 text-xs font-semibold text-muted-foreground"
  >
    {t("Só acompanhando")}<span class="font-normal tabular-nums"
      >{parts.following.length}</span
    >
  </h3>{/snippet}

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
    ask={row.ask ? askView(row.ask) : null}
    data-inbox-waiting={row.ask ? row.ask.kind : undefined}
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
