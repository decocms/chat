<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Tabs from "../../lib/studio/Tabs.svelte";
  import TabsContent from "../../lib/studio/TabsContent.svelte";
  import TabsList from "../../lib/studio/TabsList.svelte";
  import TabsTrigger from "../../lib/studio/TabsTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import AgentFoot from "../agents/AgentFoot.svelte";
  import AgentLogo from "../agents/AgentLogo.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { onThisComputer, runnerStateOf } from "../agents/runner";
  import { machineLabel } from "../agents/wizard";
  import { homeText } from "../home/copy";
  import PaceMeter from "./PaceMeter.svelte";
  import SmartUsage from "./SmartUsage.svelte";
  import { clientName, ligarOptions, type LigarOption } from "./agents";
  import { usageLines } from "./usage";
  /**
   * "Seus agents" of the smart Inbox (flag smart_inbox, approved mock v5, item 1): the one place for your agents, opened
   * from the "Seu agent" box over your name (desktop) or the bar's agent button (phone), and from the doc's "Uso da
   * semana" (on Uso e ritmo). Agents: today's list of your agents in a room (AgentFoot inline, as in Equipe: each
   * agent's own logo, its state, its switch for this room, edit, remove and "Conectar agent"), and "Ligar como @nome"
   * for an agent installed on an open computer that never joined; then how far it goes alone, read-only ("em breve": no level has a backend yet). Uso e ritmo: the week of
   * each plan with the mark of the pace, what is left at the week's end, and the 5-hour windows. Each agent shows its own logo (AgentLogo).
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
  let busy = $state<string | null>(null),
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
        <!-- Today's agents list, as in every room (AgentFoot inline, as in Equipe): each agent with its own logo, its
             state, its switch for this room, edit and remove, and "Conectar agent" with the wizard. -->
        <div data-smart-agent-list class={cn(CARD, "p-1")}>
          <AgentFoot {owner} onopen={() => {}} {origin} {lang} {phone} inline />
        </div>
        {#if never.length}<ul
            class={cn(
              CARD,
              "m-0 flex list-none flex-col divide-y divide-border p-0",
            )}
          >
            {#each never as option (key(option))}<li
                data-smart-agent="never"
                data-smart-agent-option={option.name}
                class="flex flex-col gap-2 px-3 py-3"
              >
                <span class="flex items-center gap-3"
                  ><AgentLogo kind={option.kind} dim /><span
                    class="flex min-w-0 flex-1 flex-col"
                    ><span class="truncate text-sm"
                      ><b class="font-medium">{clientName(option.kind)}</b>
                      <span class="text-muted-foreground">@{option.name}</span
                      ></span
                    ><span class="truncate text-xs text-muted-foreground"
                      >{machineLabel(
                        option.machine.name,
                        lang,
                      )}{#if option.local}
                        · {text("smartAgentThisComputer")}{/if}</span
                    ></span
                  ><span class="shrink-0 text-xs text-muted-foreground"
                    >{text("smartAgentNever")}</span
                  ></span
                >
                <span class="flex flex-wrap items-center gap-2 pl-12.5"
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
          </ul>{/if}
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
