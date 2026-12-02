<script lang="ts">
  // The room's threads as an inbox (flag sidebarInbox): chips, then one row per thread (inbox.ts).
  import type { Room } from "../../../shared/room";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { SidebarBridge } from "../../app/sidebar";
  import { epicStatusLook } from "./model";
  import { inboxRows, inboxView, type InboxFilter } from "./inbox";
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
  const chips = $derived([
    ["you", vb.t("Pra você")],
    ["all", vb.t("Todas")],
    ["done", vb.t("Done")],
  ] as const);
  const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
</script>

<div data-sidebar-inbox class="flex min-w-0 flex-col max-md:min-h-0">
  <div class="flex gap-1.5 px-1 pb-2" role="tablist">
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
        >{label}<span class="ml-1 opacity-60">{view.counts[key]}</span></button
      >{/each}
  </div>
  <div class="flex min-w-0 flex-col max-md:min-h-0 max-md:overflow-y-auto">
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
            class="absolute inset-y-0 left-0 w-[3px] bg-brand"
          ></span>{/if}
        {#if agent}<span
            aria-hidden="true"
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-warning text-xs font-semibold text-warning-foreground max-md:size-10"
            >✳</span
          >{:else}<PersonAvatar
            email={row.last?.author ?? row.epic.owner}
            version={vb.avatarVersion(row.last?.author ?? row.epic.owner ?? "")}
            class="size-8 shrink-0 max-md:size-10"
          />{/if}
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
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
            <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
              >{#if row.last}{#if youLast}<span
                    class="mr-1 tracking-[-3px] text-muted-foreground"
                    aria-hidden="true">✓✓</span
                  >{vb.t("Você")}:
                {:else if agent}<span
                    class="mr-1 inline-block size-2.5 rounded-[3px] bg-warning align-[-1px]"
                    aria-hidden="true"
                  ></span>{row.last.agent_name || row.last.via || "agent"}:
                {:else}<b class="font-medium text-foreground"
                    >{vb.name(row.last.author)}:</b
                  >
                {/if}{oneLine(row.last.text)}{/if}</span
            >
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
          {#if !row.progress.total}<span
              class={cn("text-[10.5px] font-medium", look.text)}
              >{look.label}</span
            >{/if}
        </span>
        <!-- The bottom border is the progress, in the status color (a native value: no inline styles here). -->
        <progress
          aria-hidden="true"
          value={row.progress.width * 100}
          max="100"
          class={cn(
            "absolute -bottom-px left-0 block h-0.5 w-full appearance-none border-0 bg-transparent transition-[height] duration-200 group-hover/row:h-[3px] [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-current",
            look.text,
          )}
        ></progress>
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
    {/each}
  </div>
</div>
