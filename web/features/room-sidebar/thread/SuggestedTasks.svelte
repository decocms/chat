<script lang="ts">
  /** The tasks that chat suggests for the thread. */
  let { title, tasks }: { title: string; tasks: readonly string[] } = $props();
</script>

{#if tasks.length}<h4 class="m-0 text-sm leading-5 font-semibold">
    {title}
  </h4>
  <ul class="m-0 list-disc space-y-1 pl-5">
    {#each tasks as task, index (index)}<li>
        {task}
      </li>{/each}
  </ul>{/if}
