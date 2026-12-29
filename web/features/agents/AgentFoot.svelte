<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import AgentFootSkeleton from "./AgentFootSkeleton.svelte";
  import {
    FOOT_FACE,
    FOOT_ROW,
    FOOT_SUB,
    FOOT_TEXT,
    FOOT_TITLE,
  } from "./footShape";
  import { onDestroy, untrack, type Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Collapsible from "../../lib/studio/Collapsible.svelte";
  import CollapsibleContent from "../../lib/studio/CollapsibleContent.svelte";
  import CollapsibleTrigger from "../../lib/studio/CollapsibleTrigger.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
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
  import { KIND_NAME, bringOffer, openingClient } from "./wizard";
  import AgentLogo from "./AgentLogo.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { agentMark as AGENT_MARK_OF } from "../../lib/components/agent";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import type { AgentsResult } from "../../../shared/schemas";
  /**
   * "Seus agents" at the foot of the room's sidebar, in one row: are they answering here. On a computer the row opens
   * a card above it (a popover, as the desktop app); on a phone it opens in place (an accordion): your agents in this room, each with its switch, and "Adicionar agent", which opens the
   * wizard (AgentAddWizard). With none yet, the row says so and has one button, "Conectar" (no accordion). The pencil of
   * each agent of yours opens the same dialog to edit it (its picture and name, and the room's repo folder when it
   * runs on this computer).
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
    /** The Equipe pane, under your name: the list always open, no summary row, and "Adicionar agent" at its end. */
    inline?: boolean;
    /** The smart Inbox: the row opens "Seus agents" (SmartAgents), not the accordion. */
    onsummary?: () => void;
    /** Equipe, under your name: only a quiet "Adicionar agent" row that opens the wizard. Your agents are marks on your
     *  row, and their switches stay in "Seus agents" at the foot of the sidebar (Pamela, mock v3). */
    connect?: boolean;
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
  let open = $state(false),
    adding = $state(false),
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
  const mark2 = $derived(AGENT_MARK_OF(lead?.kind));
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
  /** 5A (Pamela, thread 0d4fa0f9): no agent here and a computer of yours that can open one: "Seu @claude · não está
   *  nesta sala" and Trazer, one click (the wizard's Trazer). One line, cut with … on a phone. */
  const offer = $derived(
    empty && data
      ? bringOffer(machines, [
          ...(data.mine ?? []).map((p) => p.name),
          ...rows.map((row) => row.name),
        ])
      : null,
  );
  let bringing = $state(false);
  async function bringHere() {
    if (!offer || bringing || !owner.current()) return;
    bringing = true;
    const status = await owner.addAgent({
      machine: offer.machine.id,
      kind: offer.kind,
      name: offer.name,
    });
    bringing = false;
    // Refused: the wizard, which says why and offers the other ways.
    if (status !== null && active) startAdd();
  }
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

{#snippet face()}{#if empty}<span
      aria-hidden="true"
      data-avatar="agent"
      class={cn(
        FOOT_FACE,
        "flex items-center justify-center border-[1.5px] border-dashed border-muted-foreground text-sm text-muted-foreground",
      )}>{mark2}</span
    >{:else}<span class="relative shrink-0"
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
    >{/if}<span class={FOOT_TEXT}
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

{#snippet addRow(label: string)}<button
    type="button"
    data-agent-new
    class="flex h-11 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent pr-2 pl-2.5 text-left font-sans text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    onclick={startAdd}
    ><span
      class={cn(
        FOOT_FACE,
        "flex items-center justify-center border-[1.5px] border-dashed border-muted-foreground/60",
      )}><Icon icon="plus" class="size-4" /></span
    >{label}</button
  >{/snippet}
{#snippet mineBody()}<div data-agent-mine class="grid gap-2">
    <div class="grid gap-0.5 px-1">
      <h3 class="m-0 text-sm font-semibold">
        {L("Seus agents", "Your agents")}
      </h3>
      <p class="m-0 text-xs text-muted-foreground">
        {room ? `#${room} · ` : ""}{text("mineHere")}
      </p>
    </div>
    <div class="grid grid-cols-[minmax(0,1fr)] gap-px">
      {#if !empty}<AgentRows
          {owner}
          data={data!}
          {lang}
          {fresh}
          {phone}
          onretry={(id) => void owner.restart(id)}
          onedit={startEdit}
        />{/if}{@render addRow(text("connectAgent"))}
    </div>
  </div>{/snippet}
{#if connect}{#if data}<button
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
    >{#if phone}<Drawer bind:open={mine}
        ><DrawerContent
          side="bottom"
          closeLabel={text("close")}
          class="gap-3 overflow-y-auto px-4 pt-1 pb-4 font-sans text-foreground"
          >{@render mineBody()}</DrawerContent
        ></Drawer
      >{:else}<Popover bind:open={mine}
        >{#if mine}<PopoverContent
            customAnchor={anchor ?? undefined}
            side="left"
            align="start"
            sideOffset={8}
            class="w-80 max-w-[calc(100vw-16px)] p-2 font-sans text-foreground"
            >{@render mineBody()}</PopoverContent
          >{/if}</Popover
      >{/if}{/if}{:else if !data}<AgentFootSkeleton
    title={L("Seus agents", "Your agents")}
  />{:else if inline}
  <div
    data-agent-foot="team"
    data-agent-status={foot}
    class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-px"
  >
    {#if !empty}<AgentRows
        {owner}
        {data}
        {lang}
        {fresh}
        {phone}
        onretry={(id) => void owner.restart(id)}
        onedit={startEdit}
      />{/if}{@render addRow(text("connectAgent"))}
  </div>
{:else if empty}
  <!-- No agent yet: no accordion, one way in ("Conectar", the wizard). -->
  <div
    data-agent-foot="setup"
    data-agent-status={foot}
    class="flex min-w-0 animate-in items-center gap-1 duration-150 fade-in motion-reduce:animate-none"
  >
    {#if offer}<div class={cn(FOOT_ROW, "flex-1")} data-agent-foot-bring>
        <AgentLogo kind={offer.kind} dim /><span class={FOOT_TEXT}
          ><span data-foot-title class={FOOT_TITLE}
            >{L("Seu", "Your")} @{offer.name}</span
          ><span data-foot-sub class={cn(FOOT_SUB, "text-muted-foreground")}
            >{text("bringFootSub")}</span
          ></span
        >
      </div>
      <Button
        size="xs"
        class="shrink-0"
        data-agent-bring-foot
        disabled={bringing}
        onclick={bringHere}
        >{#if bringing}<Spinner size="2xs" />{text("wizBringing")}{:else}{text(
            "wizBring",
          )}{/if}</Button
      >{:else}<div class={cn(FOOT_ROW, "flex-1")}>
        {@render face()}
      </div>
      <Button size="xs" data-agent-connect onclick={startAdd}
        >{text("connectShort")}</Button
      >{/if}
  </div>
{:else if onsummary}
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
{:else if !phone}
  <!-- A computer: the row stays one row, and your agents open in a card of their own above it (a popover), as the
       desktop app has them. Inline under the row they read as a second agent in the room (Pamela, m6941). -->
  <Popover bind:open>
    <div
      data-agent-foot="here"
      data-agent-status={foot}
      data-agent-open={open}
      class="grid min-w-0 animate-in grid-cols-[minmax(0,1fr)] duration-150 fade-in motion-reduce:animate-none"
    >
      <PopoverTrigger>
        {#snippet child({ props })}<button
            {...props}
            type="button"
            data-agent-summary
            class={cn(
              FOOT_ROW,
              "cursor-pointer rounded-lg border-0 bg-transparent text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring data-[state=open]:bg-sidebar-accent",
            )}
            >{@render face()}<Icon
              icon="chevron-selector-vertical"
              class="size-4 shrink-0 text-muted-foreground"
            /></button
          >{/snippet}
      </PopoverTrigger>
    </div>
    <PopoverContent
      side="top"
      align="start"
      sideOffset={8}
      data-agent-panel
      aria-label={text("mineTitle")}
      class="grid w-(--bits-popover-anchor-width) max-w-[calc(100vw-16px)] min-w-64 gap-1 p-1.5 font-sans text-foreground"
    >
      <p class="m-0 px-2.5 pt-1 text-xs text-muted-foreground">
        {text("mineTitle")}
      </p>
      <div
        class="grid max-h-[min(28rem,50dvh)] grid-cols-[minmax(0,1fr)] gap-px overflow-y-auto"
      >
        <AgentRows
          {owner}
          {data}
          {lang}
          {fresh}
          {phone}
          onretry={(id) => void owner.restart(id)}
          onedit={startEdit}
        />
        {@render addRow(text("agentAdd"))}
      </div>
    </PopoverContent>
  </Popover>
{:else}
  <Collapsible bind:open>
    <div
      data-agent-foot="here"
      data-agent-status={foot}
      data-agent-open={open}
      class="grid min-w-0 animate-in grid-cols-[minmax(0,1fr)] gap-0.5 duration-150 fade-in motion-reduce:animate-none"
    >
      <div class="flex min-w-0 items-center gap-1">
        <CollapsibleTrigger>
          {#snippet child({ props })}<button
              {...props}
              type="button"
              data-agent-summary
              class={cn(
                FOOT_ROW,
                "group flex-1 cursor-pointer rounded-lg border-0 bg-transparent text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring",
              )}
              >{@render face()}<Icon
                icon="chevron-up"
                class="size-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-data-[state=open]:rotate-180 motion-reduce:transition-none"
              /></button
            >{/snippet}
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent
        data-agent-panel
        class="transition-opacity duration-200 data-[state=closed]:opacity-0 motion-reduce:transition-none"
      >
        <div
          class="grid max-h-[min(28rem,50dvh)] grid-cols-[minmax(0,1fr)] gap-px overflow-y-auto pb-1"
        >
          <AgentRows
            {owner}
            {data}
            {lang}
            {fresh}
            {phone}
            onretry={(id) => void owner.restart(id)}
            onedit={startEdit}
          />
          {@render addRow(text("agentAdd"))}
        </div>
      </CollapsibleContent>
    </div>
  </Collapsible>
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
      open = true;
      fresh = name;
    }}
  />
{/if}
