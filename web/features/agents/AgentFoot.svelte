<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import AgentAddRow from "./AgentAddRow.svelte";
  import AgentFootSkeleton from "./AgentFootSkeleton.svelte";
  import AgentLogo from "./AgentLogo.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import {
    FOOT_FACE,
    FOOT_HEAD,
    FOOT_ROW,
    FOOT_SUB,
    FOOT_TEXT,
    FOOT_TITLE,
    sawRows,
  } from "./footShape";
  import { onDestroy, untrack, type Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { RoomAgentSession } from "./room";
  import {
    agentMark,
    agentPresence,
    callableOf,
    liveAgents,
    agentStatus,
    footState,
    type FootState,
  } from "./model";
  import AgentRows from "./AgentRows.svelte";
  import { agentAvatarUrl } from "../../../shared/avatar";
  import { agentStage } from "../../../shared/agentStage";
  import {
    agentStatus as statusOf,
    agentStatusCounts,
    needsYou,
  } from "../../../shared/agentStatus";
  import {
    agentStatusSummary,
    agentStatusText,
  } from "../../../shared/agentStageText";
  import { agentStopped, stoppedAgents } from "../chat/stopped";
  import AgentAddWizard from "./AgentAddWizard.svelte";
  import { KIND_NAME, openingClient } from "./wizard";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import type { AgentsResult } from "../../../shared/schemas";
  /**
   * "Seus agents" at the foot of the room's sidebar (Gimenes, thread 0d4fa0f9 msgs 10918, 11141): your agents in this
   * room, always in view, each with its switch, and "Adicionar agent" always the last row, which opens the dialog
   * (AgentAddWizard). With many agents the rows scroll and that row stays. The same boxes while they load
   * (AgentFootSkeleton), so a change of room moves nothing. The pencil of each agent opens the same dialog to edit it.
   * A phone has no sidebar: `faces` is the room's top bar button, your agents' marks, which opens the same list in a
   * sheet. The smart Inbox keeps one row that opens its own dialog (`onsummary`).
   */
  let {
    owner,
    onopen,
    origin,
    lang = "pt",
    queue = [],
    ago = (ts: number) => new Date(ts).toLocaleTimeString(),
    phone = false,
    inline = false,
    onsummary,
    connect = false,
    faces = false,
    mine = $bindable(false),
    anchor = null,
    room = "",
    queuePanel,
  }: {
    owner: RoomAgentSession;
    onopen(): void;
    origin: string;
    lang?: "pt" | "en";
    queue?: readonly { phase: string | null }[];
    ago?: (ts: number) => string;
    /** The wizard is a bottom drawer on a phone. */
    phone?: boolean;
    /** Inside "Seus agents" of the smart Inbox: the list with no title of its own. */
    inline?: boolean;
    /** The smart Inbox: one row that opens "Seus agents" (SmartAgents), in place of the list. */
    onsummary?: () => void;
    /** Equipe, under your name: only a quiet "Adicionar agent" row that opens the wizard. Your agents are marks on your
     *  row, and their switches stay in "Seus agents" at the foot of the sidebar (Pamela, mock v3). */
    connect?: boolean;
    /** The phone's top bar: your agents' marks; a tap opens them in a sheet, or the dialog when you have none. */
    faces?: boolean;
    /** With `connect`: your agents with their switches here, open (Equipe: a click on your row, Pamela, mock v4). A
     *  popover anchored to `anchor`, a bottom sheet on a phone. The same rows and switches as the sidebar's foot. */
    mine?: boolean;
    anchor?: HTMLElement | null;
    /** The room's title, for the sub-line ("#sala · só muda aqui"). */
    room?: string;
    /** The wizard's foot: "Fila e status" (AgentQueue), when the room has one. */
    queuePanel?: Snippet;
  } = $props();
  type Agent = AgentsResult["agents"][number];
  const view = untrack(() => owner.state);
  const text = (
    key: RoomAgentCopyKey,
    vars?: Record<string, string | number>,
  ) =>
    roomAgentText(lang, key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars?.[k] ?? ""),
    );
  const data = $derived($view.data);
  const presence = $derived(agentPresence(data, owner.account, $view.now));
  const status = $derived(
    agentStatus(presence, $view.hasAgent, $view.askedAt, $view.now),
  );
  const mark = $derived(agentMark(status, queue));
  const machines = $derived(data?.machines ?? []);
  /** Your rows in the room's list (shared/callable.ts): the same names, kinds and switches as the @ list. */
  const rows = $derived(
    callableOf(data ?? { sandboxes: [], agents: [] }, owner.account).filter(
      (row) => row.email === owner.account,
    ),
  );
  /** Your agents here (src/agentEntity.ts: the runner's and the ones a session opened by hand), as their rows say,
   *  with their computer's state from `mine`. */
  const own = $derived(
    rows.flatMap((row) => {
      if (row.source !== "agent") return [];
      const p = data?.mine?.find((x) => x.id === row.id);
      return [
        {
          on: row.on,
          online: p?.online ?? false,
          // Its row's stage (AgentRows): a session that works now is no agent being opened.
          working: p ? agentStage(p, $view.now).stage === "working" : false,
          kind: "computer",
        },
      ];
    }),
  );
  /** An agent of yours whose name a sandbox here has is no row, but it is still yours to list and rename. A removed
   *  one that is still closing (or did not stop) keeps the list open, so its row shows. */
  const hasAgents = $derived(
    own.length > 0 ||
      (data?.mine?.length ?? 0) > 0 ||
      (data?.removing?.length ?? 0) > 0,
  );
  const sandboxes = $derived(machines.filter((m) => m.kind === "sandbox"));
  const empty = $derived(!sandboxes.length && !hasAgents);
  /** Your names that listen here (shared/callable.ts): one per agent, switch on, a process waiting. */
  const live = $derived(liveAgents(data, owner.account));
  type Foot = FootState;
  const foot = $derived(
    footState(
      empty,
      [...own, ...sandboxes].filter((m) => m.on),
      live.length,
      mark.state === "busy",
    ),
  );
  const DOT: Record<Foot, string> = {
    none: "",
    off: "bg-muted-foreground",
    working: "bg-brand",
    listening: "bg-brand",
    opening: "bg-warning",
    // Its computer sleeps: it comes back on its own, grey as its rows (Pamela, thread 7320b629).
    down: "bg-muted-foreground",
    paused: "bg-muted-foreground",
  };
  const percent = (a: Agent) =>
    a.context ? Math.round((a.context.tokens / a.context.window) * 100) : null;
  const summary = $derived.by(() => {
    switch (foot) {
      case "none":
        return text("hereNone");
      case "off":
        return text("hereOff");
      case "working":
        return text("hereWorking");
      case "listening": {
        const p = live.length === 1 ? percent(live[0]!) : null;
        return p === null
          ? text("footListening")
          : `${text("footListening")} · ${p}%`;
      }
      case "opening": {
        // The client being opened (Codex, Claude Code…), from its row's kind; mixed or unknown = "your agent".
        const client = openingClient(
          rows.filter((r) => r.on && !r.listening).map((r) => r.kind),
        );
        return client
          ? text("footOpening", { client })
          : text("footOpeningAgent");
      }
      case "down":
        return text("hereDown");
      case "paused":
        return text("footPaused");
      default: {
        const never: never = foot;
        return never;
      }
    }
  });
  /** The agent just added in the wizard: it grows into the list. Its status line says how it opens. */
  let adding = $state(false),
    /** The agent whose pencil opened the dialog (edit), or null (add). */
    editing = $state<string | null>(null),
    fresh = $state<string | null>(null),
    active = true;
  const L = (pt: string, en: string) => (lang === "en" ? en : pt);
  /** The agent that answers here (the first row listening, else the first on), for its mark and color: its kind, as
   *  the @ list and its messages show it. */
  const lead = $derived(
    rows.find((row) => row.listening) ?? rows.find((row) => row.on) ?? null,
  );
  /** The phone's button: the first two of your agents here. */
  const marks = $derived(
    (data?.mine ?? []).slice(0, 2).map((p) => ({
      id: p.id,
      kind: p.kind,
      on: p.on,
      url: p.avatar ? agentAvatarUrl(owner.roomId, p.id, p.avatar) : undefined,
    })),
  );
  /** The row reads like yours under it: "Agent" (or "Agents"), and how it is under that. */
  const rowTitle = $derived(
    rows.length > 1 || live.length > 1
      ? L("Seus agents", "Your agents")
      : L("Seu agent", "Your agent"),
  );
  /** The agents that stopped at a question, from the room (chat/stopped.ts). */
  const stopped = $derived(
    $view.room ? stoppedAgents($view.room, $view.now) : new Map(),
  );
  /** Each of your agents' status (shared/agentStatus.ts), for the line under "Seus agents". */
  const statuses = $derived(
    (data?.mine ?? []).map((p) =>
      statusOf(
        { ...p, stopped: agentStopped(stopped, owner.account, p) },
        $view.now,
      ),
    ),
  );
  /** One of your agents needs you: the face's dot is red and the line is strong. */
  const needs = $derived(statuses.some(needsYou));
  /** "1 ouvindo · 1 reconectando · 1 precisa de você" (Pamela, thread 7320b629); "desligados nesta sala" only when you
   *  turned them all off. One agent: its own line ("reconectando sozinho…"). Listening alone: "ouvindo · 42%". */
  const rowSub = $derived.by(() => {
    const only = statuses.length === 1 ? statuses[0]! : null;
    if (foot === "listening" && only && only.tone === "on") {
      const p = live[0] ? percent(live[0]) : null;
      return p === null
        ? text("footListening")
        : `${text("footListening")} · ${p}%`;
    }
    if ((foot === "working" && !needs) || !statuses.length) return summary;
    if (only && only.kind !== "off")
      return agentStatusText(lang, only.kind, {
        agent: KIND_NAME[data?.mine?.[0]?.kind ?? "claude"],
      });
    return agentStatusSummary(lang, agentStatusCounts(statuses)) ?? summary;
  });
  $effect(() => {
    if (data)
      sawRows(owner.roomId, (data.mine?.length ?? 0) + sandboxes.length);
  });
  function startAdd() {
    editing = null;
    mine = false;
    adding = true;
  }
  function startEdit(id: string) {
    editing = id;
    mine = false;
    adding = true;
  }
  onDestroy(() => {
    active = false;
  });
</script>

{#snippet face()}<span class="relative shrink-0"
    ><Avatar
      subject={{ kind: "agent", via: lead?.kind }}
      size="sm"
      spin={foot === "working"}
      class={cn(FOOT_FACE, "text-sm")}
    /><span
      aria-hidden="true"
      class={cn(
        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
        needs ? "bg-destructive" : DOT[foot],
      )}
    ></span></span
  ><span class={FOOT_TEXT}
    ><span data-foot-title class={FOOT_TITLE}>{rowTitle}</span><span
      data-foot-sub
      title={rowSub}
      class={cn(
        FOOT_SUB,
        // It needs you: strong words next to the red dot. Else muted: the app handles it alone.
        needs ? "font-medium text-foreground" : "text-muted-foreground",
      )}>{rowSub}</span
    ></span
  >{/snippet}

{#snippet agentRows()}{#if !empty && data}<AgentRows
      {owner}
      {data}
      {lang}
      {fresh}
      {phone}
      {ago}
      onretry={(id) => void owner.restart(id)}
      onedit={startEdit}
    />{/if}{/snippet}
{#snippet mineBody()}<div data-agent-mine class="grid gap-2">
    <div class="grid gap-0.5 px-1">
      <h3 class="m-0 text-sm font-semibold">
        {L("Seus agents", "Your agents")}
      </h3>
      <p class="m-0 text-xs text-muted-foreground">
        {room ? `#${room} · ` : ""}{text("mineHere")}
      </p>
    </div>
    <div class="grid grid-cols-[minmax(0,1fr)]">
      {@render agentRows()}<AgentAddRow {lang} onclick={startAdd} />
    </div>
  </div>{/snippet}
{#snippet mineSheet()}<Drawer bind:open={mine}
    ><DrawerContent
      side="bottom"
      closeLabel={text("close")}
      class="gap-3 overflow-y-auto px-4 pt-1 pb-4 font-sans text-foreground"
      >{@render mineBody()}</DrawerContent
    ></Drawer
  >{/snippet}
{#if faces}<button
    type="button"
    data-agent-foot="faces"
    aria-haspopup="dialog"
    aria-busy={!data}
    aria-label={data && empty
      ? text("connectAgent")
      : L("Seus agents", "Your agents")}
    class="flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-end rounded-xl border-0 bg-transparent px-2 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    onclick={() => {
      if (!data) return;
      if (empty) startAdd();
      else mine = true;
    }}
    >{#if !data}<Skeleton class="size-6 rounded-md" />{:else if empty}<span
        class="flex size-6 items-center justify-center rounded-md border border-dashed border-muted-foreground/60 text-muted-foreground"
        ><Icon icon="plus" class="size-3.5" /></span
      >{:else}{#each marks as p, i (p.id)}<span
          class={cn("rounded-md ring-2 ring-background", i > 0 && "-ml-1.5")}
          ><AgentLogo kind={p.kind} url={p.url} size="sm" dim={!p.on} /></span
        >{/each}{/if}</button
  >{@render mineSheet()}{:else if connect}{#if data}<button
      type="button"
      data-agent-new
      data-agent-foot="connect"
      aria-haspopup="dialog"
      class="flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 text-left font-sans text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      onclick={startAdd}
      ><span
        class="flex size-5 shrink-0 items-center justify-center rounded-md border border-dashed border-muted-foreground/60"
        ><Icon icon="plus" class="size-3.5" /></span
      >{text("connectAgent")}</button
    >{#if phone}{@render mineSheet()}{:else}<Popover bind:open={mine}
        >{#if mine}<PopoverContent
            customAnchor={anchor ?? undefined}
            side="left"
            align="start"
            sideOffset={8}
            class="w-80 max-w-[calc(100vw-16px)] p-2 font-sans text-foreground"
            >{@render mineBody()}</PopoverContent
          >{/if}</Popover
      >{/if}{/if}{:else if !data}<AgentFootSkeleton
    {lang}
    room={owner.roomId}
    summary={!!onsummary}
    head={!inline}
  />{:else if onsummary && !empty}
  <div
    data-agent-foot="here"
    data-agent-status={foot}
    class="grid min-w-0 grid-cols-[minmax(0,1fr)]"
  >
    <button
      type="button"
      data-agent-summary
      aria-haspopup="dialog"
      class={cn(
        FOOT_ROW,
        "cursor-pointer rounded-lg border-0 bg-transparent text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring",
      )}
      onclick={() => onsummary()}
      >{@render face()}<Icon
        icon="chevron-up"
        class="size-4 shrink-0 text-muted-foreground"
      /></button
    >
  </div>
{:else}
  <div
    data-agent-foot={inline ? "team" : "here"}
    data-agent-status={foot}
    class="grid min-w-0 animate-in grid-cols-[minmax(0,1fr)] duration-150 fade-in motion-reduce:animate-none"
  >
    {#if !inline}<p class={FOOT_HEAD}>{L("Seus agents", "Your agents")}</p>{/if}
    <!-- Four agents, then they scroll: the threads over them keep their room, and "Adicionar agent" stays in view. -->
    <div class={cn("min-w-0", !inline && "max-h-55 overflow-y-auto")}>
      {@render agentRows()}
    </div>
    <AgentAddRow {lang} onclick={startAdd} />
  </div>
{/if}
{#if data}
  <AgentAddWizard
    bind:open={adding}
    edit={editing}
    {owner}
    {data}
    {lang}
    {phone}
    {origin}
    {ago}
    {queuePanel}
    onadded={(name) => {
      fresh = name;
      // The phone's list is in a sheet: it opens on the new agent.
      if (faces || (connect && phone)) mine = true;
    }}
  />
{/if}
