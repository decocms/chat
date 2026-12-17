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
  import { onDestroy, untrack, type ComponentProps } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import SplitButton from "../../lib/studio/SplitButton.svelte";
  import Collapsible from "../../lib/studio/Collapsible.svelte";
  import CollapsibleContent from "../../lib/studio/CollapsibleContent.svelte";
  import CollapsibleTrigger from "../../lib/studio/CollapsibleTrigger.svelte";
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
  import AgentAddWizard from "./AgentAddWizard.svelte";
  import {
    KIND_NAME,
    ligarOptions,
    machineLabel,
    openingClient,
    type LigarOption,
  } from "./wizard";
  import { onThisComputer, runnerStateOf } from "./runner";
  import { agentMark as AGENT_MARK_OF } from "../../lib/components/agent";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import type { AgentsResult } from "../../../shared/schemas";
  /**
   * "Seus agents" at the foot of the room's sidebar, in one row: are they answering here. The row opens in place (an
   * accordion, no popover): your agents in this room, each with its switch, and "Adicionar agent", which opens the
   * wizard (AgentAddWizard). With none yet, the row says so and has one button (no accordion): "Ligar" when a computer
   * with the deco.chat app open has an agent installed (this computer first, then the first one), which adds it here in
   * one click, with a chevron for the other agents and the wizard (Gui: one click, not two). Else "Conectar" (the
   * wizard). The pencil of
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
  }: {
    owner: RoomAgentSession;
    onopen(): void;
    origin: string;
    lang?: "pt" | "en";
    queue?: readonly { phase: string | null }[];
    ago?: (ts: number) => string;
    /** The wizard is a bottom drawer on a phone. */
    phone?: boolean;
    /** The Equipe pane, under your name: the list always open, no summary row, and "Conectar agent" at its end. */
    inline?: boolean;
    /** The smart Inbox: the row opens "Seus agents" (SmartAgents), not the accordion. */
    onsummary?: () => void;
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
    down: "bg-warning",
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
  /** The agent just added in the wizard: it grows into the list, then says why if it does not listen in a minute. */
  const OPEN_WAIT = 60_000;
  let open = $state(false),
    adding = $state(false),
    /** The agent whose pencil opened the dialog (edit), or null (add). */
    editing = $state<string | null>(null),
    fresh = $state<string | null>(null),
    late = $state(false),
    copied = $state(""),
    timer: ReturnType<typeof setTimeout> | undefined,
    wait: ReturnType<typeof setTimeout> | undefined,
    active = true;
  function watch(name: string) {
    fresh = name;
    late = false;
    clearTimeout(wait);
    wait = setTimeout(() => {
      if (active) late = true;
    }, OPEN_WAIT);
  }
  // Listening: no error to show, and the highlight is done.
  const freshListening = $derived(
    fresh !== null && rows.some((row) => row.name === fresh && row.listening),
  );
  $effect(() => {
    if (!freshListening) return;
    clearTimeout(wait);
    late = false;
  });
  /** "Tentar de novo": off and on again, a new launch (src/seatSwitch.ts): its runner opens it fresh. */
  async function retry(agent: string) {
    if (!owner.current()) return;
    watch(fresh ?? "");
    await owner.delivery({ agent }, false);
    if (active && owner.current()) await owner.delivery({ agent }, true);
  }
  /** An agent whose computer is offline: copy the command that starts its runner. */
  async function copyFix() {
    if (!active || !owner.current()) return;
    try {
      await navigator.clipboard.writeText("deco-chat watch");
      if (active) copied = "fix";
    } catch {
      if (active) copied = "fail:fix";
    }
    clearTimeout(timer);
    timer = setTimeout(() => (copied = ""), 1500);
  }
  const fixLabel = $derived(
    copied === "fix"
      ? roomAgentText(lang, "copied")
      : copied === "fail:fix"
        ? text("copyFailed")
        : text("copyCmd"),
  );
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
  /** Your agents in their opening stages (shared/agentStage.ts): "abrindo". One that failed is not counted. */
  const openingCount = $derived(
    (data?.mine ?? []).filter((p) =>
      ["sending", "opening", "starting", "waiting"].includes(
        agentStage(p, $view.now).stage,
      ),
    ).length,
  );
  const rowSub = $derived.by(() => {
    if (foot === "listening" && (live.length > 1 || openingCount)) {
      const parts = [text("footListeningCount", { n: live.length })];
      if (openingCount)
        parts.push(text("footOpeningCount", { n: openingCount }));
      return parts.join(" · ");
    }
    if (foot === "listening") {
      const p = live[0] ? percent(live[0]) : null;
      return p === null
        ? text("footListening")
        : `${text("footListening")} · ${p}%`;
    }
    return summary;
  });
  /** With no agent here yet: the agent that "Ligar" starts, and the others for its chevron (the smart Inbox's rule). */
  const runner = untrack(() => runnerStateOf(owner));
  const quick = $derived(
    empty && data
      ? ligarOptions(
          data,
          (m) => onThisComputer($runner, m),
          lang,
          owner.account,
        )
      : { options: [], picked: null },
  );
  const quickItems = $derived([
    ...quick.options
      .filter((o) => o !== quick.picked && !o.here)
      .map((o) => ({
        key: `${o.machine.id}:${o.kind}`,
        label: `${KIND_NAME[o.kind]} · ${machineLabel(o.machine.name, lang)}`,
        onSelect: () => void quickStart(o),
      })),
    { key: "wizard", label: text("footQuickOther"), onSelect: startAdd },
  ]);
  let starting = $state(false),
    startFailed = $state(false),
    /** The one click's name refusal, for the wizard to open at its name step. */
    refused = $state<ComponentProps<typeof AgentAddWizard>["start"]>(null);
  /** One click: the agent is added on in this room (as the wizard's Adicionar, with the name it already has), then
   *  its row opens in the list and says why if it does not listen in a minute. The folder stays the runner's. */
  async function quickStart(option: LigarOption) {
    if (starting || !owner.current()) return;
    starting = true;
    startFailed = false;
    const status = await owner.addAgent({
      machine: option.machine.id,
      kind: option.kind,
      name: option.name,
    });
    if (!active) return;
    starting = false;
    if (status === 409 || status === 400) {
      // The name is taken or refused: the wizard at its name step, so the person can change it (no retry loop).
      refused = {
        machine: option.machine.id,
        kind: option.kind,
        name: option.name,
        status,
      };
      editing = null;
      adding = true;
      return;
    }
    if (status !== null) {
      startFailed = true;
      return;
    }
    open = true;
    watch(option.name);
  }
  function startAdd() {
    refused = null;
    editing = null;
    adding = true;
  }
  function startEdit(id: string) {
    editing = id;
    adding = true;
  }
  onDestroy(() => {
    active = false;
    clearTimeout(wait);
    clearTimeout(timer);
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
          DOT[foot],
        )}
      ></span></span
    >{/if}<span class={FOOT_TEXT}
    ><span data-foot-title class={FOOT_TITLE}>{rowTitle}</span><span
      data-foot-sub
      class={cn(
        FOOT_SUB,
        // Down: its dot is the warning colour; the words stay readable (the warning colour fails AA as small text).
        foot === "down" ? "text-foreground" : "text-muted-foreground",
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
{#if !data}<AgentFootSkeleton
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
        {late}
        onretry={(id) => void retry(id)}
        oncopyfix={() => void copyFix()}
        {fixLabel}
        onedit={startEdit}
      />{/if}{@render addRow(text("connectAgent"))}
  </div>
{:else if empty}
  <!-- No agent yet: no accordion, one button ("Ligar" in one click, or "Conectar", the wizard). -->
  <div
    data-agent-foot="setup"
    data-agent-status={foot}
    class="grid min-w-0 animate-in grid-cols-[minmax(0,1fr)] gap-0.5 duration-150 fade-in motion-reduce:animate-none"
  >
    <div class="flex min-w-0 items-center gap-1">
      <div class={cn(FOOT_ROW, "flex-1")}>
        {@render face()}
      </div>
      {#if quick.picked}{@const pick = quick.picked}<span
          data-agent-quick={pick.name}
          class="shrink-0"
          ><SplitButton
            size="xs"
            label={text("footQuick")}
            tooltip={text("footQuickHint", {
              name: pick.name,
              machine: machineLabel(pick.machine.name, lang),
            })}
            loading={starting}
            onclick={() => void quickStart(pick)}
            items={quickItems}
            menuAriaLabel={text("footQuickMore")}
          /></span
        >{:else}<Button size="xs" data-agent-connect onclick={startAdd}
          >{text("connectShort")}</Button
        >{/if}
    </div>
    {#if startFailed}<p
        role="alert"
        data-agent-quick-failed
        class="m-0 px-2.5 text-xs text-destructive"
      >
        {text("agentFailed")}
      </p>{/if}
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
            {late}
            onretry={(id) => void retry(id)}
            oncopyfix={() => void copyFix()}
            {fixLabel}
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
    start={refused}
    {owner}
    {data}
    {lang}
    {phone}
    {origin}
    {ago}
    onadded={(name) => {
      open = true;
      watch(name);
    }}
  />
{/if}
