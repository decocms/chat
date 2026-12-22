<script lang="ts">
  // MOCK: the one slot at the end of a thread row's preview line. A mention (a red @, no circle), else unread (the
  // red badge), else the tasks ("3/7"), else nothing. `variant`: what unread looks like.
  import { inboxTaskCount } from "../../features/room-sidebar/inbox";
  import { stateBadge, type StateBadgeInput } from "../../features/waits/badge";
  import StateBadge from "../../features/waits/StateBadge.svelte";
  import { cn } from "../../lib/studio/utils";
  let {
    variant,
    badge,
    messages,
    progress,
    done,
    t,
  }: {
    variant: "number" | "dot" | "messages";
    badge: StateBadgeInput | null;
    /** The unread messages of the thread (variant "messages"). */
    messages: number;
    progress: { done: number; total: number };
    done: boolean;
    t: (pt: string, vars?: Record<string, string | number>) => string;
  } = $props();
  const model = $derived(badge && stateBadge(badge));
  const tasks = $derived(inboxTaskCount(progress, done));
</script>

{#if model?.kind === "mention"}<span
    role="img"
    aria-label={t("menção pra você")}
    data-end-slot="mention"
    class="shrink-0 -translate-y-px text-sm leading-none font-semibold text-destructive-text"
    >@</span
  >{:else if model && badge}{#if variant === "dot"}<span
      role="img"
      aria-label={t("Não lida pra você")}
      data-end-slot="unread"
      class="size-2 shrink-0 rounded-full bg-destructive"
    ></span>{:else}<StateBadge
      input={{
        ...badge,
        count: variant === "messages" ? messages : model.count,
      }}
      {t}
      tooltip={false}
    />{/if}{:else if tasks}<span
    data-end-slot="tasks"
    class={cn(
      "shrink-0 text-[11px] tabular-nums",
      tasks.complete ? "text-success" : "text-muted-foreground",
    )}>{tasks.text}</span
  >{/if}
