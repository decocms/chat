<script lang="ts" generics="R extends InboxListRow">
  // The Inbox's list (Gimenes, mock inbox-ux "Proposta"): one row per thread that is for you, across your rooms, the
  // room sidebar's thread row (InboxRow, as InboxList draws it) with the room's name. Open threads only, newest
  // first (Gimenes: no done section). On a computer your conversations (DMs, "Você", groups) are rows of the same
  // list, the DM list's row (Pamela's v2, threadInbox.ts inboxListRows). The next page loads when the list's foot comes into view (`onmore`). No
  // actions on a row: opening it is reading it, as in the room (threadInbox.ts).
  import AgentMark from "../../lib/components/AgentMark.svelte";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import GroupAvatar from "../../lib/components/GroupAvatar.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { untrack } from "svelte";
  import { inboxDiff } from "../room-sidebar/inbox";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import { epicStatusLook } from "../room-sidebar/model";
  import type { BadgeCopy } from "../waits/badge";
  import type {
    ConversationRow,
    InboxListRow,
    ThreadInboxRow,
  } from "./threadInbox";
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
    lit = null,
  }: {
    rows: readonly R[];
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
    onopen: (row: R, event: MouseEvent) => void;
    /** The text when there is no row. */
    empty: string;
    /** More rows wait on the server: the foot of the list asks for them (onmore). */
    more?: boolean;
    onmore?: () => void;
    /** The row a briefing button points at (its key): it lights (Pamela's v2). */
    lit?: string | null;
  } = $props();
  // A request's verb in its row, and the dot's words.
  const verbOf = (row: InboxListRow) =>
    row.request
      ? { text: t(row.request.verb), label: t("Pedido pra você") }
      : null;
  const open = $derived(rows.filter((row) => !row.done));
  // A row that leaves (its thread marked done) goes out as the room sidebar's rows do (InboxList): the grid row to 0
  // and a fade, 200 ms, in its place; then it is gone. The style policy bans runtime transition styles
  // (animate:flip), so the rows under it close up with the collapse. prefers-reduced-motion: it goes at once.
  const LEAVE_MS = 200;
  const reduced = () =>
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  // `closing`: false on the frame it is drawn again (full height), true from the next frame (collapsing), so the
  // transition runs whether the row kept its element or got a new one.
  let leaving = $state(
    new Map<string, { row: R; index: number; closing: boolean }>(),
  );
  let drawn: R[] | null = null;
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
  </div>{:else if !shown.length}<p
    data-thread-inbox-empty
    role="status"
    class="m-0 px-4 py-10 text-center text-sm text-muted-foreground"
  >
    {empty}
  </p>{:else}<div data-thread-inbox class="flex min-w-0 flex-col">
    {#each shown as row, index (row.key)}{@const out =
        leaving.get(row.key)?.closing ?? false}
      {#if index > 0 && row.section && shown[index - 1]?.section && shown[index - 1]?.section !== row.section}<hr
          data-thread-inbox-divider={row.section}
          aria-hidden="true"
          class="mx-3 my-1.5 h-px border-0 bg-border"
        />{/if}
      <div
        data-thread-inbox-wrap={row.key}
        data-leaving={leaving.has(row.key) || undefined}
        class={cn(
          "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          out
            ? "pointer-events-none grid-rows-[0fr] opacity-0"
            : "grid-rows-[1fr] opacity-100",
        )}
      >
        <div class="min-h-0 overflow-hidden">
          {#if row.kind === "conversation"}{@render talk(
              row as ConversationRow,
              row,
            )}{:else}{@render line(row as ThreadInboxRow, row)}{/if}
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

{#snippet talk(row: ConversationRow, source: R)}<InboxRow
    data-thread-inbox-row={row.key}
    data-conversation-row={row.roomId}
    data-pinned={row.pinned ? "" : undefined}
    data-inbox-open=""
    selected={selected === row.key}
    lit={lit === row.key}
    verb={verbOf(row)}
    title={row.pinned ? t("Você") : row.title}
    time={row.ts && !row.pinned ? ago(row.ts) : null}
    strong={row.strong}
    preview={row.pinned && !row.request
      ? { text: t("notas, rascunhos e lembretes"), who: null }
      : row.preview}
    badge={row.badge}
    {t}
    labels={{ you: t("Você") }}
    onopen={(event) => onopen(source, event)}
  >
    {#snippet avatar()}{#if row.group}<GroupAvatar
          people={row.group.others}
          label={row.title}
        />{:else if row.dm}<PersonAvatar
          email={row.dm.email}
          version={row.dm.version ?? undefined}
          class="size-8 max-md:size-10"
        />{/if}{/snippet}
  </InboxRow>{/snippet}

{#snippet line(row: ThreadInboxRow, source: R)}{@const item = row.item}<InboxRow
    data-thread-inbox-row={row.key}
    data-inbox-open=""
    data-done={row.done ? "" : undefined}
    selected={selected === row.key}
    lit={lit === row.key}
    verb={verbOf(row)}
    title={item.title}
    place={item.room}
    time={item.ts ? ago(item.ts) : null}
    strong={row.strong}
    muted={row.done}
    done={row.done}
    preview={preview(row)}
    badge={row.badge}
    {t}
    progress={{
      value: row.progress,
      color: epicStatusLook(row.status).text,
    }}
    tip={tip(row)}
    labels={{ you: t("Você") }}
    onopen={(event) => onopen(source, event)}
  >
    {#snippet avatar()}<span class={cn("block", row.done && "opacity-45")}
        >{#if item.creator_agent && item.creator}<!-- The room's agent avatar: its tile, the person it speaks for in the corner. -->
          <span class="relative block size-8 max-md:size-10"
            ><AgentMark
              via={item.creator_agent.via ?? undefined}
              tint
              size="base"
              class="size-8 text-base max-md:size-10 max-md:text-lg"
            /><PersonAvatar
              size="xs"
              email={item.creator}
              version={avatarVersion(item.creator) ?? undefined}
              class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
            /></span
          >{:else}<PersonAvatar
            email={item.creator ?? undefined}
            version={item.creator
              ? (avatarVersion(item.creator) ?? undefined)
              : undefined}
            class="size-8 max-md:size-10"
          />{/if}</span
      >{/snippet}
  </InboxRow>{/snippet}
