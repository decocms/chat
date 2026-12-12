<script lang="ts">
  import { agentAvatarUrl } from "../../../shared/avatar";
  import type { RosterAgent } from "../../../shared/schemas";
  import type { PanelProps, Task } from "../../app/panels";
  import AgentMark from "../../lib/components/AgentMark.svelte";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Command from "../../lib/studio/Command.svelte";
  import CommandEmpty from "../../lib/studio/CommandEmpty.svelte";
  import CommandGroup from "../../lib/studio/CommandGroup.svelte";
  import CommandInput from "../../lib/studio/CommandInput.svelte";
  import CommandItem from "../../lib/studio/CommandItem.svelte";
  import CommandList from "../../lib/studio/CommandList.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import { nameMatch } from "../sandboxes/studioProjects";
  import { taskAgents } from "./owners";

  /** Who does a task: a person, or one of their agents, listed under them (you first). `onpick` gets a member's email,
   *  an agent's id, or "" for nobody. */
  let {
    task,
    room,
    agents,
    vb,
    onpick,
  }: {
    task: Task;
    room: PanelProps["room"];
    /** The room's roster; not loaded yet = only people. */
    agents?: readonly RosterAgent[];
    vb: Pick<PanelProps["vb"], "t" | "name" | "avatarVersion">;
    onpick: (owner: string) => void;
  } = $props();
  let open = $state(false);
  const live = $derived(taskAgents(agents));
  // An agent that is off or gone gives the task back to its person (read_room says the same).
  const agent = $derived(
    task.agent ? live.find((a) => a.agent_id === task.agent) : undefined,
  );
  const value = $derived(agent?.agent_id ?? task.owner ?? "");
  const person = (email: string) =>
    email === room.me ? vb.t("você") : vb.name(email);
  const agentName = (a: RosterAgent) =>
    a.email === room.me
      ? vb.t("seu {via}", { via: a.name })
      : vb.t("{via} de {who}", { via: a.name, who: vb.name(a.email) });
  const people = $derived(
    [...(room.members ?? [])].sort(
      (a, b) => Number(b === room.me) - Number(a === room.me),
    ),
  );
  function pick(owner: string) {
    open = false;
    onpick(owner);
  }
</script>

{#snippet mark(a: RosterAgent)}
  <AgentMark
    via={a.kind ?? a.name}
    url={a.avatar && a.agent_id
      ? agentAvatarUrl(room.id, a.agent_id, a.avatar)
      : undefined}
    size="2xs"
  />
{/snippet}
{#snippet row(id: string, label: string, words: string, a?: RosterAgent)}
  <CommandItem
    value={id || "none"}
    keywords={[words]}
    data-owner-option={id}
    class={cn(a && "pl-8")}
    onSelect={() => pick(id)}
  >
    {#if a}{@render mark(a)}{:else if id}<PersonAvatar
        email={id}
        version={vb.avatarVersion(id)}
        size="2xs"
      />{/if}
    <span class="truncate">{label}</span>
    {#if value === id}<Icon icon="check" class="ml-auto" />{/if}
  </CommandItem>
{/snippet}

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}
      <Button
        {...props}
        data-owner={task.id}
        data-owner-agent={agent?.agent_id}
        variant="ghost"
        size="sm"
        aria-label={`${vb.t("Responsável")}: ${agent ? agentName(agent) : task.owner ? person(task.owner) : vb.t("sem dono")}`}
        class="h-6 max-w-48 gap-1 rounded-md px-1.5 text-xs font-normal text-muted-foreground hover:text-foreground"
      >
        {#if agent}{@render mark(agent)}{/if}
        <span class="truncate"
          >{agent
            ? agentName(agent)
            : task.owner
              ? person(task.owner)
              : vb.t("sem dono")}</span
        >
        <Icon icon="chevron-down" class="size-3 opacity-50" />
      </Button>
    {/snippet}
  </PopoverTrigger>
  <PopoverContent align="start" class="w-64 p-0 font-sans">
    <Command
      filter={(_value, search, keywords) =>
        nameMatch((keywords ?? []).join(" "), search)}
    >
      <CommandInput
        size="sm"
        aria-label={vb.t("Buscar pessoa ou agent…")}
        placeholder={vb.t("Buscar pessoa ou agent…")}
      />
      <CommandList aria-label={vb.t("Responsável")}>
        <CommandEmpty>{vb.t("Ninguém com esse nome.")}</CommandEmpty>
        <CommandGroup>
          {@render row("", vb.t("sem dono"), vb.t("sem dono"))}
          {#each people as email (email)}
            {@render row(email, person(email), `${person(email)} ${email}`)}
            {#each live.filter((a) => a.email === email) as a (a.agent_id)}
              {@render row(
                a.agent_id,
                a.name,
                `${a.name} ${person(email)} ${email}`,
                a,
              )}
            {/each}
          {/each}
        </CommandGroup>
      </CommandList>
    </Command>
  </PopoverContent>
</Popover>
