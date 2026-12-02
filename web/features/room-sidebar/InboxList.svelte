<script lang="ts">
  // The room's threads as an inbox (flag sidebarInbox): chips, then one row per thread (inbox.ts).
  import type { Room } from "../../../shared/room";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import AgentMark from "../../lib/components/AgentMark.svelte";
  import { agentVia } from "../../lib/components/agent";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { SidebarBridge } from "../../app/sidebar";
  import { epicStatusLook } from "./model";
  import InboxRow from "./InboxRow.svelte";
  import { untrack } from "svelte";
  import {
    inboxDiff,
    inboxLoading,
    keepForYou,
    nextTask,
    waitKinds,
    withLeaving,
    type InboxRow as InboxRowData,
    inboxRows,
    inboxView,
    type InboxFilter,
  } from "./inbox";
  let {
    room,
    thread,
    vb,
    onopen,
  }: {
    room: Room;
    thread: string;
    vb: SidebarBridge;
    onopen: (id: string) => void;
  } = $props();
  let filter = $state<InboxFilter>("you");
  // The threads seen as for you in this room (keepForYou): a row never flickers out when a select reloads messages.
  let keptRoom = "";
  let kept = new Set<string>();
  const view = $derived.by(() => {
    if (keptRoom !== room.id) {
      keptRoom = room.id;
      kept = new Set();
    }
    return inboxView(
      keepForYou(
        inboxRows(room, (id) => vb.waitsIn(id).length > 0),
        kept,
      ),
      filter,
    );
  });
  const loading = $derived(inboxLoading(room));
  const REASON = {
    need: "precisa de você",
    mentioned: "você foi mencionado",
    wrote: "você escreveu",
    agent: "seu agent escreveu",
  } as const;
  const WAIT = {
    question: "uma pergunta pra você",
    review: "uma tarefa sua em revisão",
    agent: "seu agent espera você",
    thread: "sua thread aberta",
    answer: "uma resposta pra você",
  } as const;
  /** The row's tooltip, 3 to 5 short lines from what the room already has: status and progress, the next task, who
   *  owns it and which agent works on it, why it is for you (or what waits on you), its age and last activity. */
  function tipLines(row: InboxRowData) {
    const look = epicStatusLook(row.status);
    const lines = [
      row.progress.total
        ? `${look.label} · ${vb.t("{d}/{n} tarefas", { d: row.progress.done, n: row.progress.total })}`
        : look.label,
    ];
    if (row.progress.total) {
      const next = nextTask(row.epic);
      lines.push(
        next ? `${vb.t("Próxima:")} ${next.title}` : vb.t("Todas feitas"),
      );
    }
    const busy = vb.epicBusy(row.epic);
    const owner = row.epic.owner ? vb.name(row.epic.owner) : null;
    if (owner || busy)
      lines.push(
        [owner && `${vb.t("Dono:")} ${owner}`, busy]
          .filter(Boolean)
          .join(" · "),
      );
    const waits = row.need ? waitKinds(vb.waitsIn(row.epic.id)) : [];
    if (waits.length)
      lines.push(
        `${vb.t("Espera você:")} ${waits.map((k) => vb.t(WAIT[k])).join(", ")}`,
      );
    else if (row.forYou && row.why.length)
      lines.push(
        `${vb.t("Pra você:")} ${row.why.map((k) => vb.t(REASON[k])).join(", ")}`,
      );
    const opened = row.epic.created ? vb.ago(row.epic.created) : null;
    const last = row.at ? vb.ago(row.at) : null;
    if (opened || last)
      lines.push(
        [
          opened && vb.t("aberta há {ago}", { ago: opened }),
          last && vb.t("última há {ago}", { ago: last }),
        ]
          .filter(Boolean)
          .join(" · "),
      );
    return lines.slice(0, 5);
  }
  // Rows coming in and going out of the filter move as the agents list's rows (AgentRows.svelte): in with
  // animate-row-arrive, out with the grid rows to 0 and a fade (200 ms). A reorder is not animated: the agents list has no move motion, and the style policy bans runtime transition styles (animate:flip). A new filter
  // or the first draw does not animate; prefers-reduced-motion turns all of it off.
  const LEAVE_MS = 200;
  const reduced = () =>
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  let leaving = $state(new Map<string, { row: InboxRowData; index: number }>());
  let fresh = $state(new Set<string>());
  let drawn: {
    room: string;
    filter: InboxFilter;
    rows: InboxRowData[];
  } | null = null;
  $effect(() => {
    const rows = view.rows,
      key = filter,
      id = room.id;
    if (loading) return;
    untrack(() => {
      const before = drawn;
      drawn = { room: id, filter: key, rows };
      if (!before || before.filter !== key || before.room !== id) {
        leaving = new Map();
        fresh = new Set();
        return;
      }
      const { entered, left } = inboxDiff(
        before.rows.map((row) => row.epic.id),
        rows.map((row) => row.epic.id),
      );
      if (entered.length) fresh = new Set(entered);
      if (!left.length || reduced()) return;
      const next = new Map(leaving);
      for (const id of left) {
        const index = before.rows.findIndex((row) => row.epic.id === id);
        next.set(id, { row: before.rows[index]!, index });
        setTimeout(() => {
          const after = new Map(leaving);
          after.delete(id);
          leaving = after;
        }, LEAVE_MS);
      }
      leaving = next;
    });
  });
  const shown = $derived(withLeaving(view.rows, leaving));
  const chips = $derived([
    ["you", vb.t("Pra você")],
    ["all", vb.t("Todas")],
    ["done", vb.t("Done")],
  ] as const);
</script>

<div data-sidebar-inbox class="-mx-2 flex min-w-0 flex-col max-md:min-h-0">
  <div class="flex gap-1.5 px-3 pb-2" role="tablist">
    {#each chips as [key, label] (key)}<button
        type="button"
        role="tab"
        aria-selected={filter === key}
        data-inbox-chip={key}
        class={cn(
          "cursor-pointer rounded-full border border-sidebar-border px-2.5 py-0.5 text-xs",
          filter === key
            ? "bg-foreground text-background"
            : "bg-muted text-foreground hover:bg-accent",
        )}
        onclick={() => (filter = key)}
        >{label}{#if loading}<Skeleton
            class="ml-1 inline-block h-2.5 w-3 align-middle"
          />{:else}<span class="ml-1 opacity-60">{view.counts[key]}</span
          >{/if}</button
      >{/each}
  </div>
  <div class="flex min-w-0 flex-col max-md:min-h-0 max-md:overflow-y-auto">
    {#if loading}{#each [0, 1, 2, 3, 4] as index (index)}<div
          data-inbox-skeleton
          aria-hidden="true"
          class="flex gap-2.5 border-b border-sidebar-border px-3 py-2.5 max-md:py-3"
        >
          <Skeleton class="size-8 shrink-0 rounded-full max-md:size-10" />
          <div class="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
            <Skeleton class={cn("h-3.5", index % 2 ? "w-3/5" : "w-4/5")} />
            <Skeleton class={cn("h-3", index % 2 ? "w-11/12" : "w-3/4")} />
            <Skeleton class="mt-0.5 h-[2px] w-full" />
          </div>
        </div>{/each}{:else}
      {#each shown as row (row.epic.id)}
        {@const look = epicStatusLook(row.status)}
        {@const tip = tipLines(row)}
        {@const agent = row.last?.kind === "agent"}
        {@const youLast = !!row.last && row.last.author === room.me && !agent}
        {@const out = leaving.has(row.epic.id)}
        <div
          data-inbox-wrap={row.epic.id}
          data-leaving={out || undefined}
          class={cn(
            "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
            out
              ? "pointer-events-none grid-rows-[0fr] opacity-0"
              : "grid-rows-[1fr] opacity-100",
            fresh.has(row.epic.id) &&
              "animate-row-arrive motion-reduce:animate-none",
          )}
        >
          <div class="min-h-0 overflow-hidden">
            <InboxRow
              data-inbox-row={row.epic.id}
              selected={thread === row.epic.id}
              title={row.epic.title}
              time={row.at ? vb.ago(row.at) : null}
              strong={!!row.unread}
              muted={row.done}
              done={row.done}
              preview={row.last
                ? {
                    text: row.last.text,
                    who: youLast
                      ? { kind: "you" }
                      : agent
                        ? {
                            kind: "agent",
                            name: row.last.agent_name || "agent",
                            via: agentVia(row.last),
                          }
                        : { kind: "person", name: vb.name(row.last.author) },
                  }
                : row.unloaded
                  ? {
                      text:
                        row.unloaded === 1
                          ? vb.t("1 resposta")
                          : vb.t("{n} respostas", { n: row.unloaded }),
                      who: null,
                    }
                  : null}
              signal={row.signal}
              progress={{ value: row.progress.width, color: look.text }}
              {tip}
              labels={{
                you: vb.t("Você"),
                need: vb.t("precisa de você"),
                mention: vb.t("você foi mencionado"),
              }}
              onopen={() => onopen(row.epic.id)}
            >
              {#snippet avatar()}{#if row.creator.agent && row.creator.author}<!-- The chat's agent avatar (Message.svelte): its tile, the person it speaks for in the corner. -->
                  <span class="relative block size-8 max-md:size-10"
                    ><AgentMark
                      via={agentVia(row.creator.agent)}
                      tint
                      size="base"
                      class="size-8 text-base max-md:size-10 max-md:text-lg"
                    /><PersonAvatar
                      size="xs"
                      email={row.creator.author}
                      version={vb.avatarVersion(row.creator.author)}
                      class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
                    /></span
                  >{:else}<PersonAvatar
                    email={row.creator.author ?? undefined}
                    version={row.creator.author
                      ? vb.avatarVersion(row.creator.author)
                      : undefined}
                    class="size-8 max-md:size-10"
                  />{/if}{/snippet}
            </InboxRow>
          </div>
        </div>
      {:else}
        <p class="px-3 py-6 text-center text-[13px] text-muted-foreground">
          {filter === "you"
            ? vb.t("Nada pra você agora.")
            : vb.t("Nenhuma thread aqui.")}
        </p>
      {/each}{/if}
  </div>
</div>
