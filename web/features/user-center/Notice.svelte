<script lang="ts">
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  /**
   * A row of the user center that comes and goes (Gimenes #7427) with the motion of a new agent in "Your agents"
   * (`animate-row-arrive`): its height opens from 0, it fades in and grows from 96%, on --vb-ease-out-quint, and it
   * leaves the same way backwards. CSS only: `starting:` for the way in, a transition to the closed state for the
   * way out, and the row leaves the DOM when that transition ends (or after its time, where no transitionend
   * comes: reduced motion, a test DOM). A row already there when it is first drawn (the page or the home landing
   * with it) is drawn open, with no way in: it would push the rows under it after they are drawn (Gimenes, df22340d
   * msg 3437, the phone home's CLS).
   */
  const props: { show: boolean; children: Snippet } = $props();
  const MS = 360;
  const shownAtFirst = untrack(() => props.show);
  let mounted = $state(shownAtFirst),
    // Drawn with the page: no way in, until it has gone once.
    landed = $state(shownAtFirst);
  const leave = () => {
    mounted = false;
  };
  $effect(() => {
    if (props.show) {
      mounted = true;
      return;
    }
    landed = false;
    if (!mounted) return;
    const timer = setTimeout(leave, MS + 40);
    return () => clearTimeout(timer);
  });
  const leaveAfterMotion = (
    event: TransitionEvent & { currentTarget: Element },
  ) => {
    if (!props.show && event.target === event.currentTarget) leave();
  };
</script>

{#if mounted}<div
    data-notice={props.show ? "open" : "closed"}
    class={[
      "grid grid-cols-[minmax(0,1fr)] origin-top transition-[grid-template-rows,opacity,scale] duration-360 ease-[var(--vb-ease-out-quint)] motion-reduce:transition-none",
      props.show
        ? landed
          ? "grid-rows-[1fr] scale-100 opacity-100"
          : "grid-rows-[1fr] scale-100 opacity-100 starting:grid-rows-[0fr] starting:scale-96 starting:opacity-0"
        : "grid-rows-[0fr] scale-96 opacity-0",
    ]}
    ontransitionend={leaveAfterMotion}
  >
    <div class="min-h-0 overflow-hidden">{@render props.children()}</div>
  </div>{/if}
