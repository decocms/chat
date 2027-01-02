<script lang="ts">
  import { untrack } from "svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Tabs from "../../lib/studio/Tabs.svelte";
  import TabsContent from "../../lib/studio/TabsContent.svelte";
  import TabsList from "../../lib/studio/TabsList.svelte";
  import TabsTrigger from "../../lib/studio/TabsTrigger.svelte";
  import AgentFoot from "../agents/AgentFoot.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { onThisComputer, runnerStateOf } from "../agents/runner";
  import { homeText } from "../home/copy";
  import { neverHere, type LigarOption } from "./agents";
  import { JoinAgent, optionKey } from "./joinAgent.svelte";
  import NeverAgent from "./NeverAgent.svelte";
  import UsageTab from "./plans/UsageTab.svelte";
  import { usageLines } from "./usage";
  /**
   * "Seus agents" of the smart Inbox (approved mock v5, item 1): the one place for your agents, opened
   * from the "Seu agent" box over your name (desktop) or the bar's agent button (phone), and from the doc's "Uso da
   * semana" (on Uso e ritmo). Agents: today's list of your agents in a room (AgentFoot inline, as in Equipe: each
   * agent's own logo, its state, its switch for this room, edit, remove and "Adicionar agent"), and "Ligar como @nome"
   * for an agent installed on an open computer that never joined. Uso e ritmo: the week of each plan with the mark of the pace, what is left at the week's end, and the 5-hour windows. Each agent shows its own logo (AgentLogo).
   */
  let {
    owner,
    origin,
    lang,
    phone,
    open = $bindable(false),
    tab = $bindable("agents"),
  }: {
    owner: RoomAgentSession;
    origin: string;
    lang: "pt" | "en";
    phone: boolean;
    open?: boolean;
    tab?: "agents" | "usage";
  } = $props();
  const { view, runner, joining } = untrack(() => ({
    view: owner.state,
    runner: runnerStateOf(owner),
    joining: new JoinAgent(owner),
  }));
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const isLocal = (machine: string) => onThisComputer(runner.current, machine);
  const never = $derived(neverHere(view.current.data, isLocal, lang));
  const lines = $derived(usageLines(view.current.data?.mine, view.current.now));
  // Asks this computer's runner which agents it has, so "Ligar como" knows this computer.
  $effect(() => {
    if (phone || !open) return;
    untrack(() => owner.askRunner?.());
  });
  const join = (option: LigarOption) => void joining.join(option);
  const nothing = () => {};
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
             state, its switch for this room, edit and remove, and "Adicionar agent" with the wizard. -->
        <div
          data-smart-agent-list
          class="rounded-surface border border-border bg-card p-1"
        >
          <AgentFoot {owner} onopen={nothing} {origin} {lang} {phone} inline />
        </div>
        {#if never.length}<ul
            class="rounded-surface border border-border bg-card m-0 flex list-none flex-col divide-y divide-border p-0"
          >
            {#each never as option (optionKey(option))}<NeverAgent
                {option}
                {lang}
                disabled={!!joining.busy}
                onjoin={join}
              />{/each}
          </ul>{/if}
        {#if joining.failed}<p
            role="alert"
            class="m-0 text-sm text-destructive-text"
          >
            {text("smartAgentFailed")}
          </p>{/if}
      </TabsContent>
      <TabsContent value="usage" class="flex flex-col gap-4">
        <UsageTab {lines} {lang} />
      </TabsContent>
    </Tabs>
  </DialogContent>
</Dialog>
