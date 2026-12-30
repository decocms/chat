<script lang="ts">
  // The one slot at the end of a thread row's second line (rowEnd.ts): a red @, else the red number, else the tasks
  // ("3/7"), else a done thread's ✓. The @ and the ✓ sit in the number's 18px box, so they share its axis. The row's
  // tooltip says the rest.
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import StateBadge from "../waits/StateBadge.svelte";
  import { rowEnd, type RowEndInput } from "./rowEnd";
  import type { ThreadRowCopy } from "./threadRow";
  let {
    badge,
    progress,
    done,
    t,
  }: RowEndInput & {
    t: ThreadRowCopy;
  } = $props();
  const end = $derived(rowEnd({ badge, progress, done }));
</script>

{#if end?.kind === "mention"}<span
    role="img"
    aria-label={t("menção pra você")}
    data-state-badge="mention"
    class="inline-flex size-4.5 shrink-0 items-center justify-center text-sm leading-none font-semibold text-destructive-text"
    ><span class="-translate-y-px">@</span></span
  >{:else if end?.kind === "unread"}<StateBadge
    input={end.badge}
    {t}
    tooltip={false}
  />{:else if end?.kind === "tasks"}<span
    role="img"
    aria-label={t("{d}/{n} tarefas", {
      d: progress.done,
      n: progress.total,
    })}
    data-inbox-tasks={end.complete ? "complete" : "open"}
    class={cn(
      "shrink-0 text-[11px] tabular-nums",
      end.complete ? "text-success" : "text-muted-foreground",
    )}>{end.text}</span
  >{:else if end?.kind === "done"}<span
    data-inbox-done
    class="inline-flex size-4.5 shrink-0 items-center justify-center text-muted-foreground"
    ><Icon icon="check" size={12} aria-label={t("Feito")} /></span
  >{/if}
