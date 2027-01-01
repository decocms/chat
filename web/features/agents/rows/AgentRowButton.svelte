<script lang="ts">
  import {
    agentStatusButton,
    agentStatusCopies,
  } from "../../../../shared/agentStageText";
  import type { AgentStatusAction } from "../../../../shared/agentStatus";
  import Button from "../../../lib/studio/Button.svelte";
  import { roomAgentText } from "../roomCopy";
  import { commandFor, type RowCommands } from "./commands.svelte";
  import type { RowLanguage } from "./describe";
  import type { MyAgent } from "./list";
  /** The one button of a row, when the agent needs you. */
  let {
    agent,
    action,
    lang,
    commands,
  }: {
    agent: MyAgent;
    action: AgentStatusAction;
    lang: RowLanguage;
    commands: RowCommands;
  } = $props();
  const act = () => commands.act(agent, action);
</script>

<span class="pointer-events-none relative col-span-2 col-start-2 pt-1"
  ><Button
    variant="outline"
    size="xs"
    data-agent-action={action}
    class="pointer-events-auto"
    title={action === "retry"
      ? undefined
      : agentStatusCopies(lang, commandFor(agent, action))}
    onclick={act}
    >{commands.copied === agent.id
      ? roomAgentText(lang, "copied")
      : agentStatusButton(lang, action)}</Button
  ></span
>
