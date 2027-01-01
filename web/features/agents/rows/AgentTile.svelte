<script lang="ts" module>
  import type { AgentStatusTone } from "../../../../shared/agentStatus";
  const DOT_TONE: Record<AgentStatusTone, string> = {
    on: "bg-brand",
    wait: "bg-warning",
    off: "bg-muted-foreground",
    bad: "bg-destructive",
  };
</script>

<script lang="ts">
  import type { AgentKind } from "../../../../shared/agentKinds";
  import { cn } from "../../../lib/studio/cn";
  import AgentLogo from "../AgentLogo.svelte";
  /** The agent's picture, or its kind's mark, with its status as a dot. Off (`dim`): black and white, no dot. */
  let {
    kind,
    tone,
    dim,
    url,
  }: {
    kind: AgentKind | "cloud";
    tone: AgentStatusTone;
    dim: boolean;
    url?: string;
  } = $props();
</script>

<span class="relative flex shrink-0"
  ><span class={cn("flex", dim && "grayscale")}
    ><AgentLogo {kind} {url} size="md" {dim} /></span
  >{#if !dim}<span
      class={cn(
        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
        DOT_TONE[tone],
      )}
    ></span>{/if}</span
>
