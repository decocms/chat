<script lang="ts">
  import type { Task } from "../../../app/panels";
  import Badge from "../../../lib/studio/Badge.svelte";
  import Progress from "../../../lib/studio/Progress.svelte";
  import type { Translate } from "../../../lib/translate";
  import { doneCount } from "./tasks";
  let { tasks, t }: { tasks: readonly Task[]; t: Translate } = $props();
  const done = $derived(doneCount(tasks));
</script>

<header class="flex items-center gap-3">
  <h3 class="m-0 font-sans text-sm font-semibold">
    {t("Tarefas")}
  </h3>
  <!-- Count and bar only when there is something to count (Gimenes #3957): a new epic has none. -->
  {#if tasks.length}<Badge>{done}/{tasks.length}</Badge>
    <Progress
      data-task-progress
      aria-label={t("Tarefas")}
      value={(done / tasks.length) * 100}
      aria-valuetext={`${done}/${tasks.length}`}
      class="ml-auto max-w-24"
    />{/if}
</header>
