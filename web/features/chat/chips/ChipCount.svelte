<script lang="ts">
  import type { ChipMotion } from "../arrivals";
  import { countClass } from "./chips";
  /** A chip's number. It rolls: the old one leaves while the new one comes in. */
  let {
    move,
    count,
    own,
  }: { move: ChipMotion | undefined; count: number; own: boolean } = $props();
  /** The motion whose old number is gone. */
  let rolled = $state.raw<number | null>(null);
  function gone() {
    rolled = move?.seq ?? null;
  }
</script>

<b
  data-reaction-number
  class={[
    "inline-grid overflow-hidden text-xs tabular-nums",
    own
      ? "font-semibold text-brand-purple-text"
      : "font-medium text-muted-foreground",
  ]}
  >{#key move?.seq}{#if move?.from !== undefined && rolled !== move.seq}<span
        aria-hidden="true"
        data-reaction-old
        class={[
          "col-start-1 row-start-1 motion-reduce:hidden",
          move.up ? "animate-count-out-up" : "animate-count-out-down",
        ]}
        onanimationend={gone}>{move.from}</span
      >{/if}<span class={["col-start-1 row-start-1", countClass(move)]}
      >{count}</span
    >{/key}</b
>
