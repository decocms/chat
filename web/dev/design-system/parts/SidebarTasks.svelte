<script lang="ts">
  /** The tasks under a project of the sidebar, each with its line to the project. */
  let { tasks }: { tasks: string[] } = $props();
</script>

<ul class="flex flex-col">
  {#each tasks as task, index (task)}
    <li class="relative">
      <span
        aria-hidden="true"
        class="border-sidebar-border absolute top-0 left-4 h-1/2 w-3 rounded-bl-lg border-b border-l"
      ></span>
      {#if index < tasks.length - 1}
        <span
          aria-hidden="true"
          class="border-sidebar-border absolute top-1/2 bottom-0 left-4 border-l"
        ></span>
      {/if}
      <a
        href="#task"
        class="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground flex h-8 items-center rounded-lg pr-2 pl-9 text-sm transition-colors"
      >
        <span class="truncate">{task}</span>
      </a>
    </li>
  {/each}
</ul>
