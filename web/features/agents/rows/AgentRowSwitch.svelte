<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Switch from "../../../lib/studio/Switch.svelte";
  import AgentGauge from "../AgentGauge.svelte";
  import type { RowCommands } from "./commands.svelte";
  import {
    switchLabel,
    type AgentDescription,
    type RowLanguage,
  } from "./describe";
  import type { MyAgent } from "./list";
  /** One place: the gauge, and the switch over it with the mouse or the keyboard on the row. With no usage known, the
   *  switch alone. No hover (a phone): the gauge, and the switch is in the card. */
  let {
    agent,
    is,
    lang,
    commands,
  }: {
    agent: MyAgent;
    is: AgentDescription;
    lang: RowLanguage;
    commands: RowCommands;
  } = $props();
  const turn = (on: boolean) => commands.deliver({ agent: agent.id }, on);
</script>

<span class="pointer-events-none relative grid size-9 place-items-center"
  >{#if is.week}<AgentGauge
      pct={is.week.pct}
      quiet={!agent.on || is.asleep}
      label={is.used}
      class={cn(
        "col-start-1 row-start-1 transition-opacity duration-100 motion-reduce:transition-none [@media(hover:hover)]:group-hover:opacity-0 [@media(hover:hover)]:group-has-focus-visible:opacity-0",
        (!agent.on || is.week.stale) && "opacity-60",
      )}
    />{/if}<span
    class={cn(
      "pointer-events-auto col-start-1 row-start-1 flex",
      is.week &&
        "opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-has-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:none)]:hidden",
    )}
    ><Switch
      checked={agent.on}
      onCheckedChange={turn}
      aria-label={switchLabel(lang, agent.name)}
    /></span
  ></span
>
