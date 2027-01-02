<script lang="ts" module>
  const wordOf = ({ on, listening, paused }: MySandbox) =>
    !on
      ? "rowOff"
      : listening
        ? "rowListening"
        : paused
          ? "footPaused"
          : "rowOpening";
  const toneOf = ({ on, listening, paused }: MySandbox) =>
    listening ? "on" : on && !paused ? "wait" : "off";
</script>

<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Switch from "../../../lib/studio/Switch.svelte";
  import AgentTile from "./AgentTile.svelte";
  import AgentWord from "./AgentWord.svelte";
  import type { RowCommands } from "./commands.svelte";
  import { rowText, switchLabel, type RowLanguage } from "./describe";
  import type { MySandbox } from "./list";
  import { ROW } from "./shape";
  /** One of your cloud sandboxes. Its switch is its machine's. */
  let {
    sandbox,
    lang,
    commands,
  }: { sandbox: MySandbox; lang: RowLanguage; commands: RowCommands } =
    $props();
  const word = $derived(rowText(lang, wordOf(sandbox)));
  function turn(on: boolean) {
    const { machine } = sandbox;
    if (machine) commands.deliver({ machine }, on);
  }
</script>

<div
  data-agent-machine={sandbox.machine}
  data-agent-sandbox={sandbox.id}
  class="flex min-w-0 items-center gap-1 rounded-lg pr-1.5 pl-1.5 hover:bg-sidebar-accent"
>
  <div class={cn(ROW, !sandbox.on && "text-muted-foreground")}>
    <AgentTile kind="cloud" tone={toneOf(sandbox)} dim={!sandbox.on} /><span
      class="grid min-w-0 flex-1"
      ><span class="flex h-5 min-w-0 items-center gap-1.5"
        ><span class="truncate text-sm font-medium">@{sandbox.name}</span
        ><AgentWord {word} label={word} /></span
      ><span class="truncate text-xs leading-4 text-muted-foreground"
        >{rowText(lang, "rowCloud")}</span
      ></span
    >
  </div>
  <span class="grid size-9 shrink-0 place-items-center"
    ><Switch
      checked={sandbox.on}
      onCheckedChange={turn}
      aria-label={switchLabel(lang, sandbox.name)}
    /></span
  >
</div>
