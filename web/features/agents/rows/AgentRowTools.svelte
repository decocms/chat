<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { roomAgentText } from "../roomCopy";
  import type { RowCommands } from "./commands.svelte";
  import type { RowLanguage } from "./describe";
  import type { MyAgent } from "./list";
  /** Edit and remove on hover or focus, no ⋮ (Gimenes #6487), in the middle of the row as the switch (#11657); always
   *  shown where there is no hover, and when they are all that the row has (`down`). */
  let {
    agent,
    down,
    lang,
    commands,
  }: {
    agent: MyAgent;
    down: boolean;
    lang: RowLanguage;
    commands: RowCommands;
  } = $props();
  const edit = () => commands.edit(agent);
  const remove = () => void commands.remove(agent);
</script>

<span
  class={cn(
    "pointer-events-auto relative shrink-0 items-center",
    down
      ? "flex"
      : "hidden group-hover:flex group-has-focus-visible:flex [@media(hover:none)]:flex",
  )}
>
  <IconButton
    variant="ghost"
    size="icon-sm"
    label={`${roomAgentText(lang, "agentEdit")} @${agent.name}`}
    data-agent-edit={agent.id}
    onclick={edit}><Icon icon="pencil-01" /></IconButton
  ><IconButton
    variant="ghost"
    size="icon-sm"
    label={`${roomAgentText(lang, "agentRemove")} @${agent.name}`}
    data-agent-remove={agent.id}
    disabled={commands.busy}
    class="hover:text-destructive-text"
    onclick={remove}><Icon icon="trash-01" /></IconButton
  >
</span>
