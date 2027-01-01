<script lang="ts" module>
  const card = ({ name, kind }: MyAgent) => ({ name, kind });
  const cardLabel = ({ name }: MyAgent, { label, used }: AgentDescription) =>
    [`@${name}`, label, used].filter(Boolean).join(", ");
  const cardTitle = ({ label, meta, used }: AgentDescription) =>
    [label, meta, used].filter(Boolean).join(" · ");
</script>

<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import CardPopover from "../../profile/CardPopover.svelte";
  import AgentRowButton from "./AgentRowButton.svelte";
  import AgentRowSwitch from "./AgentRowSwitch.svelte";
  import AgentRowTools from "./AgentRowTools.svelte";
  import AgentTile from "./AgentTile.svelte";
  import AgentWord from "./AgentWord.svelte";
  import type { RowCommands } from "./commands.svelte";
  import {
    STATUS_TONE,
    type AgentDescription,
    type RowLanguage,
  } from "./describe";
  import type { MyAgent } from "./list";
  /** One of your agents. The whole row opens its card: the button lies under the row's content, and the switch, edit,
   *  remove and the one button are over it. `fresh`: it was just added, and grows into the list. */
  let {
    agent,
    is,
    fresh,
    account,
    picture,
    lang,
    commands,
  }: {
    agent: MyAgent;
    is: AgentDescription;
    fresh: boolean;
    account: string;
    picture?: string;
    lang: RowLanguage;
    commands: RowCommands;
  } = $props();
</script>

<div
  data-agent-row-wrap={agent.id}
  data-agent-stage={is.stage}
  data-agent-down={is.down ? "" : undefined}
  class={cn(
    "grid grid-cols-[minmax(0,1fr)]",
    fresh && "animate-row-arrive motion-reduce:animate-none",
  )}
>
  <div
    data-agent={agent.id}
    data-agent-on={agent.on}
    data-agent-tone={is.tone}
    class={cn(
      "group relative grid min-h-12 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg py-1.5 pr-1.5 pl-2.5 font-sans text-sm text-foreground hover:bg-sidebar-accent",
      (!agent.on || is.asleep) && "text-muted-foreground",
      fresh && "animate-row-flash motion-reduce:animate-none",
    )}
  >
    <CardPopover
      email={account}
      agent={card(agent)}
      {lang}
      side="right"
      label={cardLabel(agent, is)}
      title={cardTitle(is)}
      class="absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    />
    <span class="pointer-events-none relative"
      ><AgentTile
        kind={agent.kind}
        tone={is.tone}
        dim={!agent.on}
        url={picture}
      /></span
    ><span class="pointer-events-none relative grid min-w-0"
      ><!-- As tall as the name: its 28 px buttons overflow into the row's padding, so the row stays two lines high. -->
      <span class="flex h-5 min-w-0 items-center gap-1.5">
        <span class="truncate text-sm font-medium">@{agent.name}</span>
        <span
          class={cn(
            "flex shrink-0",
            !is.down &&
              "[@media(hover:hover)]:group-hover:hidden [@media(hover:hover)]:group-has-focus-visible:hidden",
          )}><AgentWord word={is.word} label={is.label} spin={is.spin} /></span
        ></span
      ><!-- Its model and where it runs; strong words in their place when it needs you. "CLI" and "app" are in its card. -->
      <span
        data-agent-line
        class={cn(
          "truncate text-xs leading-4",
          agent.taken
            ? "text-foreground"
            : STATUS_TONE[is.tone === "bad" ? "bad" : "off"],
        )}>{is.meta}</span
      ></span
    ><span class="pointer-events-none relative flex items-center gap-1">
      <AgentRowTools {agent} down={is.down} {lang} {commands} />
      {#if !is.down}<AgentRowSwitch {agent} {is} {lang} {commands} />{/if}</span
    >{#if !agent.taken && is.action}<AgentRowButton
        {agent}
        action={is.action}
        {lang}
        {commands}
      />{/if}
  </div>
</div>
