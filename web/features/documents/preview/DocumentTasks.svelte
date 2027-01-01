<script lang="ts">
  import type { PanelProps } from "../../../app/panels";
  import Tasks from "../../tasks/Tasks.svelte";
  /** The task list inside the doc. */
  let { tasks, epic }: { tasks: PanelProps; epic: string | null } = $props();
</script>

<section data-document-tasks class="my-3">
  <Tasks {...tasks} thread={epic ?? "main"} />
</section>
