<script lang="ts">
  import Tasks from "../../tasks/Tasks.svelte";
  import type { DocumentScope } from "./scope.svelte";
  /** The task list inside the doc. */
  let { scope }: { scope: DocumentScope } = $props();
</script>

<section data-document-tasks class="my-3">
  <Tasks {...scope.taskProps} thread={scope.epicId ?? "main"} />
</section>
