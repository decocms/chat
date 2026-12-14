<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import Tabs from "../../lib/studio/Tabs.svelte";
  import TabsContent from "../../lib/studio/TabsContent.svelte";
  import TabsList from "../../lib/studio/TabsList.svelte";
  import TabsTrigger from "../../lib/studio/TabsTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import AgentAddWizard from "../agents/AgentAddWizard.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { onThisComputer, runnerStateOf } from "../agents/runner";
  import { machineLabel } from "../agents/wizard";
  import { homeText } from "../home/copy";
  import PaceMeter from "./PaceMeter.svelte";
  import SmartUsage from "./SmartUsage.svelte";
  import {
    chipState,
    clientName,
    ligarOptions,
    type ChipState,
    type LigarOption,
  } from "./agents";
  import { usageLines } from "./usage";
  /**
   * "Seus agents" of the smart Inbox (flag smart_inbox, approved mock v5, item 1): the one place for your agents, opened
   * from the "Seu agent" box over your name (desktop) or the bar's agent button (phone), and from the doc's "Uso da
   * semana" (on Uso e ritmo). Agents: each agent of yours with its @name, its computer, its state and its switch for
   * this room (off here uses no plan), and "Ligar como @nome" for an agent installed on an open computer that never
   * joined; then how far it goes alone, read-only ("em breve": no level has a backend yet). Uso e ritmo: the week of
   * each plan with the mark of the pace, what is left at the week's end, and the 5-hour windows. The icon is a generic
   * agent, never a client's logo.
   */
  let {
    owner,
    origin,
    lang = "pt",
    phone = false,
    open = $bindable(false),
    tab = $bindable("agents"),
  }: {
    owner: RoomAgentSession;
    origin: string;
    lang?: "pt" | "en";
    phone?: boolean;
    open?: boolean;
    tab?: "agents" | "usage";
  } = $props();
  const view = untrack(() => owner.state);
  const runner = untrack(() => runnerStateOf(owner));
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  const data = $derived($view.data);
  const agents = $derived(
    (data?.mine ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      client: clientName(p.kind),
      machine: machineLabel(p.machine_name ?? "", lang),
      on: p.on,
      state: chipState(p, $view.now),
    })),
  );
  const STATE: Record<ChipState, Parameters<typeof homeText>[1]> = {
    free: "smartAgentFree",
    busy: "smartAgentBusy",
    starting: "smartAgentStarting",
    off: "smartAgentOff",
  };
  const DOT: Record<ChipState, string> = {
    free: "bg-success",
    busy: "bg-warning",
    starting: "bg-warning",
    off: "bg-muted-foreground",
  };
  // Installed on a computer whose app is open, and never in this room: one click, with the name it already has.
  const never = $derived(
    data
      ? ligarOptions(
          data,
          (m) => onThisComputer($runner, m),
          lang,
        ).options.filter((o) => !o.here)
      : [],
  );
  const lines = $derived(usageLines(data?.mine ?? [], $view.now));
  const five = $derived(
    lines.flatMap((line) =>
      line.pace?.fiveHour ? [{ line, five: line.pace.fiveHour }] : [],
    ),
  );
  const locale = $derived(lang === "en" ? "en-US" : "pt-BR");
  const hour = (at: number) =>
    new Date(at).toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
    });
  let wizard = $state(false),
    busy = $state<string | null>(null),
    failed = $state(false);
  // Asks this computer's runner which agents it has, so "Ligar como" knows this computer.
  $effect(() => {
    if (open && !phone) untrack(() => owner.askRunner?.());
  });
  const key = (o: LigarOption) => `${o.machine.id}:${o.kind}`;
  async function ligar(option: LigarOption) {
    if (busy) return;
    busy = key(option);
    failed = false;
    const status = await owner.addAgent({
      machine: option.machine.id,
      kind: option.kind,
      name: option.name,
    });
    busy = null;
    if (status !== null) failed = true;
  }
  const LEVELS = [
    ["smartLevelConservative", "smartLevelConservativeHint"],
    ["smartLevelProactive", "smartLevelProactiveHint"],
    ["smartLevelMadMax", "smartLevelMadMaxHint"],
  ] as const;
  const CARD = "rounded-surface border border-border bg-card";
</script>

<Dialog bind:open>
  <DialogContent
    data-smart-agents
    closeLabel={lang === "en" ? "Close" : "Fechar"}
    class="max-h-[90dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto font-sans text-foreground"
  >
    <DialogTitle>{text("smartAgents")}</DialogTitle>
    <DialogDescription>{text("smartAgentsHint")}</DialogDescription>
    <Tabs bind:value={tab} class="gap-3">
      <TabsList class="w-full">
        <TabsTrigger value="agents" data-smart-tab="agents"
          >{text("smartTabAgents")}</TabsTrigger
        ><TabsTrigger value="usage" data-smart-tab="usage"
          >{text("smartTabUsage")}</TabsTrigger
        >
      </TabsList>
      <TabsContent value="agents" class="flex flex-col gap-4">
        <ul
          class={cn(
            CARD,
            "m-0 flex list-none flex-col divide-y divide-border p-0",
          )}
        >
          {#each agents as agent (agent.id)}<li
              data-smart-agent={agent.state}
              class="flex items-center gap-3 px-3 py-3"
            >
              <span
                class="relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted"
                ><Icon icon="cpu-chip-01" size={16} /><span
                  aria-hidden="true"
                  class={cn(
                    "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-card",
                    DOT[agent.state],
                  )}
                ></span></span
              ><span class="flex min-w-0 flex-1 flex-col"
                ><span class="truncate text-sm"
                  ><b class="font-medium">{agent.client}</b>
                  <span class="text-muted-foreground">@{agent.name}</span></span
                ><span class="truncate text-xs text-muted-foreground"
                  >{agent.machine}</span
                >{#if !agent.on}<span
                    data-smart-agent-off-here
                    class="mt-1 w-fit rounded-md bg-muted px-1.5 text-xs text-muted-foreground"
                    >{text("smartAgentOffHere")}</span
                  >{/if}</span
              ><span
                class="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
                ><span class={cn("size-1.5 rounded-full", DOT[agent.state])}
                ></span>{text(STATE[agent.state])}</span
              ><Switch
                checked={agent.on}
                onCheckedChange={(on) =>
                  void owner.delivery({ agent: agent.id }, on)}
                aria-label={text("smartAgentSwitch", {
                  name: `@${agent.name}`,
                })}
              />
            </li>{/each}
          {#each never as option (key(option))}<li
              data-smart-agent="never"
              data-smart-agent-option={option.name}
              class="flex flex-col gap-2 px-3 py-3"
            >
              <span class="flex items-center gap-3"
                ><span
                  class="relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                  ><Icon icon="cpu-chip-01" size={16} /></span
                ><span class="flex min-w-0 flex-1 flex-col"
                  ><span class="truncate text-sm"
                    ><b class="font-medium">{clientName(option.kind)}</b>
                    <span class="text-muted-foreground">@{option.name}</span
                    ></span
                  ><span class="truncate text-xs text-muted-foreground"
                    >{machineLabel(option.machine.name, lang)}{#if option.local}
                      · {text("smartAgentThisComputer")}{/if}</span
                  ></span
                ><span
                  class="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
                  ><span class="size-1.5 rounded-full bg-muted-foreground"
                  ></span>{text("smartAgentNever")}</span
                ></span
              >
              <span class="flex flex-wrap items-center gap-2 pl-11"
                ><Button
                  size="sm"
                  data-smart-agent-ligar={option.name}
                  disabled={!!busy}
                  onclick={() => void ligar(option)}
                  >{text("smartAgentLigarAs", { name: option.name })}</Button
                ><span class="text-xs text-muted-foreground"
                  >{text("smartAgentLigarHint")}</span
                ></span
              >
            </li>{/each}
          <li class="px-1 py-1">
            <Button
              variant="ghost"
              size="sm"
              data-smart-agent-new
              class="w-full justify-start"
              onclick={() => {
                open = false;
                wizard = true;
              }}><Icon icon="plus" />{text("smartAgentNew")}</Button
            >
          </li>
        </ul>
        {#if failed}<p role="alert" class="m-0 text-sm text-destructive">
            {text("smartAgentFailed")}
          </p>{/if}
        <section data-smart-autonomy class="flex flex-col gap-2">
          <h3 class="m-0 flex items-center gap-2 text-sm font-semibold">
            {text("smartAutonomy")}<span
              class="rounded-md bg-muted px-1.5 text-xs font-normal text-muted-foreground"
              >{text("smartAutonomySoon")}</span
            >
          </h3>
          <!-- Read-only: no level has a backend yet (the mock's "Proativo" is how the agent works today). -->
          <ul class="m-0 flex list-none flex-col gap-2 p-0 opacity-60">
            {#each LEVELS as [label, hint], index (label)}<li
                class={cn(
                  CARD,
                  "flex items-start gap-3 px-3 py-2.5",
                  index === 1 && "border-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  class={cn(
                    "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-foreground",
                  )}
                  >{#if index === 1}<span
                      class="size-2 rounded-full bg-foreground"
                    ></span>{/if}</span
                ><span class="flex flex-col"
                  ><b class="text-sm font-medium">{text(label)}</b><span
                    class="text-xs text-muted-foreground">{text(hint)}</span
                  ></span
                >
              </li>{/each}
          </ul>
          <p class="m-0 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Icon icon="lock-01" size={14} class="mt-0.5 shrink-0" />{text(
              "smartAutonomyNote",
            )}
          </p>
        </section>
      </TabsContent>
      <TabsContent value="usage" class="flex flex-col gap-4">
        <SmartUsage {lines} {lang} full />
        {#each five as { line, five: window } (line.key)}<section
            data-smart-five={line.key}
            class={cn(CARD, "flex flex-col gap-2 px-3 py-3")}
          >
            <p class="m-0 flex items-center justify-between gap-2 text-sm">
              <b class="font-medium"
                >{text("smartUsageFive", { client: line.client })}</b
              ><span class="tabular-nums"
                >{text("smartUsageFiveUsed", { n: window.pct })}</span
              >
            </p>
            <PaceMeter
              value={window.pct}
              label={text("smartUsageFive", { client: line.client })}
            />
            {#if window.resetsAt}<p class="m-0 text-xs text-muted-foreground">
                {text("smartUsageFiveRenews", { time: hour(window.resetsAt) })}
              </p>{/if}
          </section>{/each}
      </TabsContent>
    </Tabs>
  </DialogContent>
</Dialog>

{#if data}<AgentAddWizard
    bind:open={wizard}
    {owner}
    {data}
    {lang}
    {phone}
    {origin}
  />{/if}
