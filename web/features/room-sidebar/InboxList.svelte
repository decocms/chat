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
  import {
    inboxLoading,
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
  const view = $derived(
    inboxView(
      inboxRows(room, (id) => vb.waitsIn(id).length > 0),
      filter,
    ),
  );
  const loading = $derived(inboxLoading(room));
  const chips = $derived([
    ["you", vb.t("Pra você")],
    ["all", vb.t("Todas")],
    ["done", vb.t("Done")],
  ] as const);
  const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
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
      {#each view.rows as row (row.epic.id)}
        {@const look = epicStatusLook(row.status)}
        {@const tip = row.progress.total
          ? `${look.label} · ${vb.t("{d}/{n} tarefas", { d: row.progress.done, n: row.progress.total })}`
          : look.label}
        {@const agent = row.last?.kind === "agent"}
        {@const youLast = !!row.last && row.last.author === room.me && !agent}
        <button
          type="button"
          data-inbox-row={row.epic.id}
          aria-current={thread === row.epic.id ? "page" : undefined}
          class={cn(
            "group/row relative flex w-full min-w-0 cursor-pointer gap-2.5 border-0 border-b border-sidebar-border bg-transparent px-3 py-2.5 text-left font-sans text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring max-md:py-3",
            thread === row.epic.id && "bg-sidebar-accent",
          )}
          onclick={(event) => {
            if (event.currentTarget.isConnected) onopen(row.epic.id);
          }}
        >
          {#if thread === row.epic.id}<span
              aria-hidden="true"
              class="absolute inset-y-0 left-0 z-[1] w-[3px] bg-brand"
            ></span>{/if}
          {#if row.creator.agent && row.creator.author}<!-- The chat's agent avatar (Message.svelte): its tile, the person it speaks for in the corner. -->
            <span class="relative z-[1] size-8 shrink-0 max-md:size-10"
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
              class="relative z-[1] size-8 shrink-0 max-md:size-10"
            />{/if}
          <span class="relative z-[1] flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="flex min-w-0 items-center gap-1.5">
              <span
                class={cn(
                  "min-w-0 flex-1 truncate text-[13px]",
                  row.unread ? "font-semibold" : "font-medium",
                  row.done && "text-muted-foreground",
                )}>{row.epic.title}</span
              >
              {#if row.at}<span
                  class={cn(
                    "shrink-0 text-[11px]",
                    row.unread ? "text-foreground" : "text-muted-foreground",
                  )}>{vb.ago(row.at)}</span
                >{/if}
            </span>
            <span class="flex min-w-0 items-center gap-1.5">
              {#if row.pending}<Skeleton class="h-3 w-3/4" />{:else}<span
                  class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                  >{#if row.last}{#if youLast}<span
                        class="mr-1 tracking-[-3px] text-muted-foreground"
                        aria-hidden="true">✓✓</span
                      >{vb.t("Você")}:{" "}
                    {:else if agent}<!-- The chat's agent mark, tinted by provider (AgentMark), in small. --><span
                        class="mr-1 inline-flex align-[-2px]"
                        ><AgentMark
                          via={agentVia(row.last)}
                          tint
                          size="3xs"
                        /></span
                      >{row.last.agent_name || row.last.via || "agent"}:{" "}
                    {:else}<b class="font-medium text-foreground"
                        >{vb.name(row.last.author)}:</b
                      >{" "}
                    {/if}{oneLine(row.last.text)}{/if}</span
                >{/if}
              {#if row.signal?.kind === "need"}<span
                  data-inbox-signal="need"
                  title={vb.t("precisa de você")}
                  class="size-2 shrink-0 rounded-full bg-warning"
                ></span>{:else if row.signal?.kind === "mention"}<span
                  data-inbox-signal="mention"
                  title={vb.t("você foi mencionado")}
                  class="grid size-[18px] shrink-0 place-items-center rounded-full bg-brand text-[11px] font-bold text-brand-foreground"
                  >@</span
                >{:else if row.signal?.kind === "unread"}<span
                  data-inbox-signal="unread"
                  class="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-semibold text-brand-foreground"
                  >{row.signal.n}</span
                >{/if}{#if row.done}<span class="text-xs text-muted-foreground"
                  >✓</span
                >{/if}
            </span>
            <!-- The progress, a thin bar under the preview in the status color: done/total, full with no tasks. A native
               value: no inline styles here. -->
            <progress
              aria-hidden="true"
              value={row.progress.width * 100}
              max="100"
              class={cn(
                "mt-1 block h-[2px] w-full appearance-none overflow-hidden rounded-full border-0 bg-transparent [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-current",
                look.text,
              )}
            ></progress>
          </span>
          <span
            aria-hidden="true"
            class="pointer-events-none absolute right-3 -bottom-2.5 z-10 rounded-md bg-foreground px-1.5 py-1 text-[11px] leading-none whitespace-nowrap text-background opacity-0 transition-opacity group-hover/row:opacity-100"
            >{tip}</span
          >
        </button>
      {:else}
        <p class="px-3 py-6 text-center text-[13px] text-muted-foreground">
          {filter === "you"
            ? vb.t("Nada pra você agora.")
            : vb.t("Nenhuma thread aqui.")}
        </p>
      {/each}{/if}
  </div>
</div>
