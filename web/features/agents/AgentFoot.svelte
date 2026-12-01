<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Button from "../../lib/studio/Button.svelte";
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
  } from "./model";
  import AgentPersonas from "./AgentPersonas.svelte";
  import { agentStage } from "../../../shared/agentStage";
  import AgentAddWizard from "./AgentAddWizard.svelte";
  import {
    AGENT_TILES,
    agentMark as AGENT_MARK_OF,
    agentProvider,
  } from "../../lib/components/agent";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import type { AgentsResult } from "../../../shared/schemas";
  /**
   * "Seus agents" at the foot of the room's sidebar, in one row: are they answering here. The row opens in place (an
   * accordion, no popover): your agents in this room, each with its switch, and "Adicionar agent", which opens the
   * wizard (AgentAddWizard). With none yet, the row says so and connects.
   */
  let {
    owner,
    onopen,
    origin,
    lang = "pt",
    queue = [],
    ago = (ts: number) => new Date(ts).toLocaleTimeString(),
    phone = false,
  }: {
    owner: RoomAgentSession;
    onopen(): void;
    origin: string;
    lang?: "pt" | "en";
    queue?: readonly { phase: string | null }[];
    ago?: (ts: number) => string;
    /** The wizard is a bottom drawer on a phone. */
    phone?: boolean;
  } = $props();
  type Agent = AgentsResult["agents"][number];
  const view = untrack(() => owner.state),
    runner = untrack(() => owner.runner.state);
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
  /** Your agents (src/personas.ts), as their rows say, with their computer's state from `personas`. With them, the
   *  list is theirs (each with its switch here); the machine rows stay only for cloud sandboxes. */
  const personas = $derived(
    rows.flatMap((row) =>
      row.source === "agent"
        ? [
            {
              on: row.on,
              online:
                data?.personas?.find((p) => p.id === row.id)?.online ?? false,
            },
          ]
        : [],
    ),
  );
  /** An agent of yours whose name a sandbox here has is no row, but it is still yours to list and rename. */
  const hasPersonas = $derived(
    personas.length > 0 || (data?.personas?.length ?? 0) > 0,
  );
  const sandboxes = $derived(machines.filter((m) => m.kind === "sandbox"));
  const listed = $derived(hasPersonas ? sandboxes : machines);
  const empty = $derived(!machines.length && !hasPersonas);
  /** Your names that listen here (shared/callable.ts): one per agent, switch on, a process waiting. */
  const live = $derived(liveAgents(data, owner.account));
  /** Sessions you opened by hand that are switched on here: with them on, the footer is not "off". */
  const sessionsOn = $derived(
    rows.filter((row) => row.source === "session" && row.on),
  );
  type Foot =
    "none" | "off" | "working" | "listening" | "opening" | "down" | "paused";
  const foot = $derived.by((): Foot => {
    if (empty) return "none";
    const on = [
      ...personas.map((p) => ({ ...p, kind: "computer" })),
      ...sessionsOn.map(() => ({ on: true, online: true, kind: "computer" })),
      ...listed,
    ].filter((m) => m.on);
    if (!on.length) return "off";
    if (live.length) return mark.state === "busy" ? "working" : "listening";
    if (on.some((m) => m.online)) return "opening";
    return on.some((m) => m.kind !== "sandbox") ? "down" : "paused";
  });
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
      case "opening":
        return text("footOpening");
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
  async function retry(persona: string) {
    if (!owner.current()) return;
    watch(fresh ?? "");
    await owner.delivery({ persona }, false);
    if (active && owner.current()) await owner.delivery({ persona }, true);
  }
  async function copyFix() {
    if (!active || !owner.current()) return;
    try {
      await navigator.clipboard.writeText("deco-chat herdr");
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
  const provider = $derived(agentProvider(lead?.kind));
  const mark2 = $derived(AGENT_MARK_OF(provider));
  /** The row reads like yours under it: "Agent" (or "Agents"), and how it is under that. */
  const rowTitle = $derived(
    rows.length > 1 || live.length > 1
      ? L("Seus agents", "Your agents")
      : L("Seu agent", "Your agent"),
  );
  /** Your agents in their opening stages (shared/agentStage.ts): "abrindo". One that failed is not counted. */
  const openingCount = $derived(
    (data?.personas ?? []).filter((p) =>
      ["sending", "opening", "starting"].includes(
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
  function startAdd() {
    adding = true;
  }
  onDestroy(() => {
    active = false;
    clearTimeout(timer);
    clearTimeout(wait);
  });
</script>

{#if data}
  <Collapsible bind:open>
    <div
      data-agent-foot={empty ? "setup" : "here"}
      data-agent-status={foot}
      data-agent-open={open}
      class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5"
    >
      <div class="flex min-w-0 items-center gap-1">
        <CollapsibleTrigger>
          {#snippet child({ props })}<button
              {...props}
              type="button"
              data-agent-summary
              class="group flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-sans text-foreground hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring"
              ><span
                aria-hidden="true"
                class={cn(
                  "relative flex size-7 shrink-0 items-center justify-center rounded-lg text-sm",
                  empty
                    ? "border-[1.5px] border-dashed border-muted-foreground text-muted-foreground"
                    : AGENT_TILES[provider],
                )}
                ><span
                  class={foot === "working"
                    ? "inline-block animate-[spin_3s_linear_infinite] motion-reduce:animate-none"
                    : ""}>{mark2}</span
                >{#if !empty}<span
                    class={cn(
                      "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
                      DOT[foot],
                    )}
                  ></span>{/if}</span
              ><span class="grid min-w-0 flex-1"
                ><span class="truncate text-sm font-medium">{rowTitle}</span
                ><span
                  class={cn(
                    "truncate text-xs",
                    foot === "down" ? "text-warning" : "text-muted-foreground",
                  )}>{rowSub}</span
                ></span
              >{#if !empty}<Icon
                  icon="chevron-down"
                  class="size-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                />{/if}</button
            >{/snippet}
        </CollapsibleTrigger>
        {#if empty}<Button size="xs" data-agent-connect onclick={startAdd}
            >{text("connectShort")}</Button
          >{/if}
      </div>
      <CollapsibleContent
        data-agent-panel
        class="transition-opacity duration-200 data-[state=closed]:opacity-0 motion-reduce:transition-none"
      >
        <div
          class="grid max-h-[min(28rem,50dvh)] grid-cols-[minmax(0,1fr)] gap-px overflow-y-auto pb-1"
        >
          <AgentPersonas
            {owner}
            {data}
            {lang}
            {ago}
            runner={$runner.available}
            {fresh}
            {late}
            onretry={(id) => void retry(id)}
            oncopyfix={() => void copyFix()}
            {fixLabel}
          />
          <button
            type="button"
            data-agent-persona-new
            class="flex h-11 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent pr-2 pl-2.5 text-left font-sans text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            onclick={startAdd}
            ><span
              class="flex size-8 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-dashed border-muted-foreground/60"
              ><Icon icon="plus" class="size-4" /></span
            >{text("personaAdd")}</button
          >
        </div>
      </CollapsibleContent>
    </div>
  </Collapsible>
  <AgentAddWizard
    bind:open={adding}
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
