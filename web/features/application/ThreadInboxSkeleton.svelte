<script lang="ts">
  // The Inbox list's one loading state (Gimenes, df22340d msg 4121): the list draws it until its first page, and the
  // computer's shell draws it where the list will be before your account answers (AppShell), so a load shows one
  // skeleton, never a spinner and then this.
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  let { label }: { label: string } = $props();
</script>

<div
  data-thread-inbox-loading
  role="status"
  aria-label={label}
  class="grid gap-px"
>
  {#each [0, 1, 2, 3] as index (index)}<div
      class="grid grid-cols-[32px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 px-3 py-2.5"
    >
      <Skeleton class="size-8 rounded-full" />
      <Skeleton class="h-3.5 w-2/5 self-center" />
      <Skeleton
        class={cn("col-start-2 h-3", index % 2 ? "w-3/4" : "w-11/12")}
      />
    </div>{/each}
</div>
