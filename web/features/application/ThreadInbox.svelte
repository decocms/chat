<script lang="ts">
  // The Inbox's list (Gimenes, Inbox v3): one row per thread that is for you, across your rooms, in the DM list's row
  // (InboxRow) and with the room's own thread row (ThreadRow, as InboxList): the thread's opener with the room's tile in the corner, the title and
  // the time, then "room · Name: preview" and the red number. Open threads only (Gimenes: no done section), in one
  // list, newest first (msg 4594), through the pill's filter (`filter`, list-pills): the threads where you wrote, were mentioned or your agent spoke; one that
  // asks something of you (threadInbox.ts inboxAsk) carries its reason, request, priority and next action on its row. An agent's line names whose agent it
  // is ("Claude de Ana: … você …": that "você" is Ana). The next page loads when the list's foot comes into view
  // (`onmore`). A click opens its thread as every open does: at what you last read, else the end
  // (threadInbox.ts inboxTarget); a right-click, a long press or Shift+F10 opens the room's thread menu (`onmenu`).
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import ThreadInboxSkeleton from "./ThreadInboxSkeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { untrack, type Snippet } from "svelte";
  import { DIGIT_ROWS, inboxDiff } from "../room-sidebar/inbox";
  import {
    arrangeList,
    type ListFilter,
    type ListRowFacts,
  } from "../list-pills/model";
  import { createFlipList } from "../../lib/components/flipList";
  import ThreadRow from "../room-sidebar/ThreadRow.svelte";
  import {
    rowShortcut,
    threadWhy,
    type RowShortcut,
    type ThreadRowAbout,
  } from "../room-sidebar/threadRow";
  import { digitTarget } from "../room-sidebar/rowKeys";
  import { macKeys } from "../app-navigation/shortcut";
  import ThreadMenu from "../room-sidebar/ThreadMenu.svelte";
  import { copyThreadLink } from "../room-sidebar/threadActions";
  import type { BadgeCopy } from "../waits/badge";
  import {
    inboxDismissSeenId,
    keepOpen,
    openPlace,
    threadFacts,
    type InboxAsk,
    type OpenPlace,
    type ThreadInboxRow,
  } from "./threadInbox";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import { dueLabel } from "../broadcasts/model";
  let {
    rows,
    drafts,
    conversations = [],
    conversation,
    me,
    loading = false,
    holding = false,
    selected = null,
    t,
    ago,
    name,
    avatarVersion,
    onopen,
    empty,
    more = false,
    onmore,
    roomIcon,
    lang,
    menuOwner,
    onstatus,
    filter = "all",
    keys = false,
  }: {
    rows: readonly ThreadInboxRow[];
    /** Your email: your own last line reads "✓✓ Você:". */
    me: string;
    /** The list's page is not in yet: the skeleton, and no row (a row drawn before the page would move when it
     *  comes). */
    loading?: boolean;
    /** A new page is on its way: the rows keep the order drawn last until it comes, so the list moves once, when its
     *  page and /api/me are both in (inbox.ts `phase`). A row that was not drawn goes to its place. */
    holding?: boolean;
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
    /** A room's icon (its tile in the row's corner), by id; null: the marble its name draws. Required, as `lang`: a
     *  list that left it out drew every room's marble on a phone where the computer drew its icon (Gimenes, df22340d
     *  msg 3484). Pass home/model.ts `roomIconById`. */
    roomIcon: (bookId: string) => string | null;
    lang: "pt" | "en";
    /** The owner of the Inbox that can dismiss notifications. Pinned previews have no row menu. */
    menuOwner?: ApplicationInbox;
    /** The desktop list can mark a thread done and navigate away from its open pane. */
    onstatus?: (
      binding: InboxBinding,
      row: ThreadInboxRow,
      say: (text: string) => void,
    ) => void;
    /** DMs and groups share the threads' order. Each one is drawn by `conversation`. */
    conversations?: readonly {
      key: string;
      at: number;
      unread: boolean;
      /** Its red number. */
      red?: number;
      /** The pills' facts of the conversation (list-pills/model.ts conversationFacts). */
      facts?: ListRowFacts;
    }[];
    /** The pill's filter (list-pills): Não lidas, Esperando você, Abertas. Left out: every row. */
    filter?: ListFilter;
    conversation?: Snippet<[string, RowShortcut | null]>;
    /** ⌘1 to ⌘8 open the first rows, as in a room's list: only the sidebar's list, the one that is always in view. */
    keys?: boolean;
    /** The rows with an unsent draft on this device, by row key (InboxNav, composer/drafts.ts `unsent`). */
    drafts?: ReadonlyMap<string, string>;
  } = $props();
  const menuState = $derived(menuOwner?.state);
  let menu = $state.raw<{
    binding: InboxBinding;
    row: ThreadInboxRow;
    seenId: number;
    trigger: HTMLElement;
    point: MenuPoint;
    keyboard: boolean;
  } | null>(null);
  let announcement = $state("");
  const say = (text: string) => (announcement = text);
  const openMenu =
    (row: ThreadInboxRow) => (trigger: HTMLElement, point?: MenuPoint) => {
      const binding = $menuState?.binding;
      if (!binding || !menuOwner?.owns(binding)) return;
      const box = trigger.getBoundingClientRect();
      menu = {
        binding,
        row,
        seenId: inboxDismissSeenId(row, drafts?.get(row.key)),
        trigger,
        point: point ?? { x: box.left + 12, y: box.bottom },
        keyboard: !point,
      };
    };
  function closeMenu() {
    const trigger = menu?.keyboard ? menu.trigger : null;
    menu = null;
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    });
  }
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
  // The keys in the order drawn last: `holding` keeps it.
  let held = new Map<string, number>();
  // The row open beside the list keeps its place until another opens (openPlace): a new message moves it as you read it.
  let opened: OpenPlace = null;
  const lines = $derived.by(() => {
    const threads = shown.map((row) => ({
      kind: "thread" as const,
      key: row.key,
      row,
      at: row.item.ts,
      unread: row.strong,
      red: row.badge?.count ?? 0,
      facts: threadFacts(row),
    }));
    opened = openPlace(opened, selected, held);
    // Newest first, through the pill's filter (list-pills/model.ts arrangeList). The open row is never left out, and
    // keeps its place.
    const sorted = keepOpen(
      arrangeList(
        [
          ...threads,
          ...conversations.map((item) => ({
            kind: "conversation" as const,
            ...item,
            red: item.red ?? 0,
            facts: item.facts ?? {
              at: item.at,
              unread: item.unread || (item.red ?? 0) > 0,
              waitsOnYou: (item.red ?? 0) > 0,
              open: false,
            },
          })),
        ],
        filter,
        (line) => line.facts,
        (line) => line.key === selected,
      ),
      opened,
    );
    let out = sorted;
    if (holding) {
      const kept = sorted
        .filter((line) => held.has(line.key))
        .sort((a, b) => held.get(a.key)! - held.get(b.key)!);
      let next = 0;
      out = sorted.map((line) => (held.has(line.key) ? kept[next++]! : line));
    }
    held = new Map(out.map((line, index) => [line.key, index]));
    return out;
  });
  let list = $state<HTMLElement | null>(null);
  // The first rows by their place, threads and conversations alike (a row on its way out has no key).
  const digits = $derived(
    keys && !loading
      ? lines
          .filter((line) => !leaving.has(line.key))
          .slice(0, DIGIT_ROWS)
          .map((line) => line.key)
      : [],
  );
  const shortcutOf = (key: string) => {
    const digit = digits.indexOf(key) + 1;
    return digit ? rowShortcut(digit, macKeys, t) : null;
  };
  /** A click on the row, as Alt+↓ does (listKeys.ts stepKey): a conversation's row is its own component. */
  function onwindowkey(event: KeyboardEvent) {
    const key = digits.length ? digitTarget(event, digits) : null;
    if (!key) return;
    const row = [
      ...(list?.querySelectorAll<HTMLElement>(
        ":scope > [data-thread-inbox-wrap]",
      ) ?? []),
    ]
      .find((wrap) => wrap.dataset.threadInboxWrap === key)
      ?.querySelector<HTMLElement>("a, button");
    row?.scrollIntoView({ block: "nearest" });
    row?.click();
  }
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
  /** Who asks, by name: the wait's, else the address book's. */
  const asker = (ask: InboxAsk) =>
    ask.from ? ask.from.name || name(ask.from.email) : null;
  /** A row that waits on you, in words: why (who asks what), the request, and what you do next. No priority pill:
   *  the priority shows only in chat's summary of the day (Pamela, 2026-12-17); it still orders the rows. */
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
              : ask.kind === "broadcast"
                ? [
                    [
                      t("Comunicado de {name}", { name: who ?? "" }),
                      ask.broadcast?.due
                        ? t("prazo {date}", {
                            date: dueLabel(ask.broadcast.due, lang),
                          })
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    ask.broadcast?.mode === "ack"
                      ? t("Marcar como ciente")
                      : t("Marcar como feito"),
                  ]
                : ask.kind === "stale"
                  ? [t("Parada há 3 dias"), t("Decidir o próximo passo")]
                  : [t("Pronta pra fechar"), t("Marcar como feita")];
    return {
      reason,
      text: ask.text,
      next: ask.more ? `${next} · ${t("e mais {n}", { n: ask.more })}` : next,
      nextLabel: t("Próxima ação"),
    };
  }
  /** What the row's tooltip says from what the Inbox knows: the thread's state, and what is asked of you and what you
   *  do next, or why the thread is here. "need" is not a reason: a thread that waits on you now has its ask, and an
   *  old "need" (it only grows) says nothing about now. */
  function about(
    row: ThreadInboxRow,
    ask: ReturnType<typeof askView> | null,
  ): ThreadRowAbout {
    return {
      status: row.known ? row.status : null,
      why: ask
        ? [
            ask.reason,
            ...(ask.text ? [`“${ask.text.replace(/\s+/g, " ").trim()}”`] : []),
            `${ask.nextLabel}: ${ask.next}`,
          ]
        : [
            threadWhy(
              row.item.why.filter((why) => why !== "need"),
              t,
            ) ?? `${t("Pra você:")} ${t("você acompanha esta thread")}`,
          ],
    };
  }
</script>

<svelte:window onkeydown={onwindowkey} />

{#if loading}<ThreadInboxSkeleton
    label={t("Carregando…")}
  />{:else if !lines.length}<p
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
            )}{:else}{@render conversation?.(
              entry.key,
              shortcutOf(entry.key),
            )}{/if}
        </div>
      </div>
    {/each}
    <!-- One loading row per page: the next page's rows take its place and a new row follows them, so the row
         never moves down (a moved row counts as a layout shift; Gimenes, df22340d msg 3296). -->
    {#if more && onmore}{#key lines.length}<div
          data-thread-inbox-more
          use:nearEnd={onmore}
          role="status"
          aria-label={t("Carregando…")}
          class="grid grid-cols-[32px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 px-3 py-2.5"
        >
          <Skeleton class="size-8 rounded-full" />
          <Skeleton class="h-3.5 w-2/5 self-center" />
          <Skeleton class="col-start-2 h-3 w-3/4" />
        </div>{/key}{/if}
  </div>{/if}

{#snippet line(row: ThreadInboxRow)}{@const item = row.item}{@const last =
    item.last}{@const ask = row.ask ? askView(row.ask) : null}<ThreadRow
    data-thread-inbox-row={row.key}
    data-inbox-open=""
    data-done={row.done ? "" : undefined}
    data-inbox-waiting={row.ask?.kind}
    selected={selected === row.key}
    title={item.title}
    at={item.ts}
    strong={row.strong}
    done={row.done}
    progress={item.tasks}
    creator={{ author: item.creator, agent: item.creator_agent }}
    last={last && {
      author: last.author,
      text: last.text,
      kind: last.kind,
      agentName: last.name,
      via: last.via,
    }}
    about={about(row, ask)}
    draft={drafts?.get(row.key)}
    badge={row.badge}
    {ask}
    room={{ title: item.room, icon: roomIcon(item.book_id), lang }}
    {me}
    name={(email) =>
      (email === last?.author && last.author_name) || name(email)}
    {avatarVersion}
    {ago}
    {t}
    onopen={(event) => onopen(row, event)}
    menu={menuOwner && !row.done ? openMenu(row) : undefined}
    menuOpen={menu?.row.key === row.key && menu.binding === $menuState?.binding}
    shortcut={shortcutOf(row.key)}
  />{/snippet}

{#key menu}{#if menu && menu.binding === $menuState?.binding}{@const {
      row,
      binding,
      point,
      seenId,
    } = menu}<ThreadMenu
      epic={{ id: row.item.thread, title: row.item.title, done: row.done }}
      {point}
      {t}
      onclose={closeMenu}
      oncopy={() => {
        if (menuOwner?.owns(binding))
          void copyThreadLink(row.item.book_id, row.item.thread, say, t);
      }}
      ondismiss={() =>
        void menuOwner?.dismiss(binding, row.item, seenId, say, t)}
      onstatus={onstatus && (() => onstatus?.(binding, row, say))}
    />{/if}{/key}
{#if menuOwner}<p role="status" aria-live="polite" class="sr-only">
    {announcement}
  </p>{/if}
