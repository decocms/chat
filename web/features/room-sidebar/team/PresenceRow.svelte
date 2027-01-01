<script lang="ts" module>
  const SURFACES = {
    sidebar: { ring: "ring-sidebar", hover: "hover:bg-sidebar-accent" },
    background: { ring: "ring-background", hover: "hover:bg-accent" },
  } as const;
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { agentProvider } from "../../../lib/components/agent";
  import Badge from "../../../lib/studio/Badge.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Progress from "../../../lib/studio/Progress.svelte";
  import {
    agentPercent,
    contextMeter,
    presenceState,
    presenceTitle,
    type PresenceAgent,
  } from "./presence";
  /** One agent under its person: its mark, name, state and context. The hover card's attributes come in `rest`. */
  let {
    agent,
    surface,
    large,
    t,
    ago,
    ...rest
  }: {
    agent: PresenceAgent;
    surface: keyof typeof SURFACES;
    large: boolean;
    t: (text: string, vars?: Record<string, string | number>) => string;
    ago: (ts: number) => string;
    [key: string]: unknown;
  } = $props();
  const uid = $props.id();
  const percent = $derived(agentPercent(agent));
  const tone = () => SURFACES[surface];
</script>

<button
  {...rest}
  type="button"
  aria-labelledby="{uid}-text"
  data-agent-presence
  data-agent-provider={agentProvider(agent.via)}
  data-agent-listening={agent.listening}
  data-agent-on={agent.on}
  class={cn(
    "box-border flex cursor-default flex-col gap-1 rounded-lg border-0 bg-transparent px-2 py-1 text-left font-sans text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring",
    large
      ? "ml-9 w-[calc(100%-2.25rem)] py-1.5 text-sm"
      : "ml-7 w-[calc(100%-1.75rem)] text-xs",
    tone().hover,
    !agent.on && "opacity-60",
  )}
>
  <span id="{uid}-text" class="flex w-full items-center gap-2">
    <span class="relative inline-flex shrink-0">
      <Avatar
        subject={{ kind: "agent", via: agent.via }}
        size={large ? "xs" : "2xs"}
        tint
        class={large ? "text-xs" : "text-[0.625rem]"}
      /><span
        data-status-dot={agent.listening ? "listening" : "idle"}
        class={cn(
          "absolute -right-0.5 -bottom-0.5 rounded-full ring-2",
          large ? "size-2.5" : "size-2",
          tone().ring,
          agent.listening ? "bg-brand" : "bg-muted-foreground",
        )}
      ></span>
    </span><span class="min-w-0 flex-1 truncate"
      >{presenceTitle(agent)}{#if agent.who && (agent.name || agent.role)}
        <!-- Its @name here (claude, claude-2, a role): how its human calls this one when they have two. -->
        <Badge
          size="sm"
          variant="neutral"
          data-agent-role={agent.role ?? undefined}
          data-agent-name={agent.name ?? undefined}
          >@{agent.name ?? agent.role}</Badge
        >{/if}</span
    ><span class="shrink-0">{presenceState(agent, percent, t, ago)}</span>
  </span>
  {#if percent !== null}<Progress
      data-context-bar
      aria-hidden="true"
      value={percent}
      class={cn(
        large
          ? "ml-8 h-1 w-[calc(100%-2rem)]"
          : "ml-6 h-[3px] w-[calc(100%-1.5rem)]",
        contextMeter(percent),
      )}
    />{/if}
</button>
