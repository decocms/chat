<script lang="ts">
  import type { PanelBridge, Task } from "../../../app/panels";
  import { AGENT_NAMES } from "../../../lib/components/agent";
  import { cn } from "../../../lib/studio/cn";
  import { doingProvider, doingSince } from "../doing";
  import { doingWho } from "./tasks";
  /** Who is on the task and since when, in place of the owner (the agent works for its human, who owns the task). */
  let {
    task,
    now,
    vb,
  }: { task: Task; now: number; vb: Pick<PanelBridge, "t" | "name"> } =
    $props();
  const since = $derived(doingSince(task, now, vb.t));
</script>

<span data-task-doing-line class="px-1.5 leading-6"
  ><span class={cn("font-medium", AGENT_NAMES[doingProvider(task)])}
    >{doingWho(task, vb)}</span
  >{#if since}{` · ${since}`}{/if}</span
>
