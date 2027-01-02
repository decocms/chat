<script lang="ts" module>
  const DOT: Record<FootState, string> = {
    none: "",
    off: "bg-muted-foreground",
    working: "bg-brand",
    listening: "bg-brand",
    opening: "bg-warning",
    // Its computer sleeps: it comes back on its own, grey as its rows (Pamela, thread 7320b629).
    down: "bg-muted-foreground",
    paused: "bg-muted-foreground",
  };
  const subjectOf = ({ kind }: FootDescription) => ({
    kind: "agent" as const,
    via: kind,
  });
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import {
    FOOT_FACE,
    FOOT_ROW,
    FOOT_SUB,
    FOOT_TEXT,
    FOOT_TITLE,
  } from "../footShape";
  import type { FootState } from "../model";
  import type { FootDescription } from "./describe";
  /** Your agents as one row that opens "Seus agents". It reads like yours under it: "Agent" (or "Agents"), and how it
   *  is under that. */
  let { is, onclick }: { is: FootDescription; onclick: () => void } = $props();
  // It needs you: strong words next to the red dot. Else muted: the app handles it alone.
  const words = $derived(
    is.needs ? "font-medium text-foreground" : "text-muted-foreground",
  );
</script>

{#snippet face()}<span class="relative shrink-0"
    ><Avatar
      subject={subjectOf(is)}
      size="sm"
      spin={is.state === "working"}
      class={cn(FOOT_FACE, "text-sm")}
    /><span
      aria-hidden="true"
      class={cn(
        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
        is.needs ? "bg-destructive" : DOT[is.state],
      )}
    ></span></span
  ><span class={FOOT_TEXT}
    ><span data-foot-title class={FOOT_TITLE}>{is.title}</span><span
      data-foot-sub
      title={is.sub}
      class={cn(FOOT_SUB, words)}>{is.sub}</span
    ></span
  >{/snippet}
<div
  data-agent-foot="here"
  data-agent-status={is.state}
  class="grid min-w-0 grid-cols-[minmax(0,1fr)]"
>
  <button
    type="button"
    data-agent-summary
    aria-haspopup="dialog"
    class={cn(
      FOOT_ROW,
      "cursor-pointer rounded-lg border-0 bg-transparent text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring",
    )}
    {onclick}
    >{@render face()}<Icon
      icon="chevron-up"
      class="size-4 shrink-0 text-muted-foreground"
    /></button
  >
</div>
