<script lang="ts">
  import type { WorkLine } from "./footer";
  /** The thread that an agent took a message to. */
  let {
    epic,
    onopen,
  }: {
    epic: NonNullable<WorkLine["epic"]>;
    onopen?: (thread: string) => void;
  } = $props();
  const open = () => onopen?.(epic.id);
</script>

<button
  type="button"
  data-working-epic={epic.id}
  class="cursor-pointer border-0 bg-transparent p-0 font-sans font-medium text-inherit underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
  onclick={open}>{epic.title}</button
>
