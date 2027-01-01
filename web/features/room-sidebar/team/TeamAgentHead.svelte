<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import TeamMarkTile from "../TeamMarkTile.svelte";
  import {
    MARK_DOT,
    markName,
    markStatus,
    MUTED,
    PROVIDER_NAME,
    type TeamMark,
  } from "../teamMarks";
  /** An agent's first lines: its mark, @name, client · machine, and its state. */
  let {
    mark,
    ring,
    lang,
  }: { mark: TeamMark; ring?: string; lang: "pt" | "en" } = $props();
  const where = () =>
    [PROVIDER_NAME[mark.provider], mark.machine].filter(Boolean).join(" · ");
</script>

<div class="flex min-w-0 items-start gap-2.5">
  <TeamMarkTile {mark} size="md" {ring} />
  <span class="grid min-w-0 flex-1">
    <span data-team-agent-name class="truncate text-sm font-medium"
      >{markName(mark)}</span
    ><span class={MUTED}>{where()}</span>
  </span>
  <span
    data-team-mark-status={mark.state}
    class="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs"
    ><span
      aria-hidden="true"
      class={cn("size-1.5 rounded-full", MARK_DOT[mark.state])}
    ></span>{markStatus(mark, lang)}</span
  >
</div>
