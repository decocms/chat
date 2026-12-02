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
        <InboxRow
          data-inbox-row={row.epic.id}
          selected={thread === row.epic.id}
          title={row.epic.title}
          time={row.at ? vb.ago(row.at) : null}
          strong={!!row.unread}
          muted={row.done}
          done={row.done}
          pending={row.pending}
          preview={row.last
            ? {
                text: row.last.text,
                who: youLast
                  ? { kind: "you" }
                  : agent
                    ? {
                        kind: "agent",
                        name: row.last.agent_name || row.last.via || "agent",
                        via: agentVia(row.last),
                      }
                    : { kind: "person", name: vb.name(row.last.author) },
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
      {:else}
        <p class="px-3 py-6 text-center text-[13px] text-muted-foreground">
          {filter === "you"
            ? vb.t("Nada pra você agora.")
            : vb.t("Nenhuma thread aqui.")}
        </p>
      {/each}{/if}
  </div>
</div>
