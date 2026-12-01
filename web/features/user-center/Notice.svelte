<script lang="ts">
  import type { Snippet } from "svelte";
  import { onDestroy } from "svelte";
  /**
   * A row of the user center that comes and goes (Gimenes #7427) with the motion of a new agent in "Your agents"
   * (`animate-row-arrive`): its height opens from 0, it fades in and grows from 96%, on --vb-ease-out-quint, and it
   * leaves the same way backwards. CSS only: `starting:` for the way in, a transition to the closed state for the
   * way out, and the row leaves the DOM when that transition ends (or after its time, where no transitionend
   * comes: reduced motion, a test DOM).
   */
  let { show, children }: { show: boolean; children: Snippet } = $props();
  const MS = 360;
  let mounted = $state(show),
    timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    clearTimeout(timer);
    if (show) mounted = true;
    else if (mounted) timer = setTimeout(() => (mounted = false), MS + 40);
  });
  onDestroy(() => clearTimeout(timer));
</script>

{#if mounted}<div
    data-notice={show ? "open" : "closed"}
    class={[
      "grid grid-cols-[minmax(0,1fr)] origin-top transition-[grid-template-rows,opacity,scale] duration-360 ease-[var(--vb-ease-out-quint)] motion-reduce:transition-none",
      show
        ? "grid-rows-[1fr] scale-100 opacity-100 starting:grid-rows-[0fr] starting:scale-96 starting:opacity-0"
        : "grid-rows-[0fr] scale-96 opacity-0",
    ]}
    ontransitionend={(event) => {
      if (!show && event.target === event.currentTarget) mounted = false;
    }}
  >
    <div class="min-h-0 overflow-hidden">{@render children()}</div>
  </div>{/if}
