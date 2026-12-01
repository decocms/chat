<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import {
    AGENT_TILES,
    agentMark,
    type AgentProvider,
  } from "../../lib/components/agent";
  import type { AgentKind } from "../../../shared/agentKinds";
  /** An agent's tile by its kind (its provider's color and mark), or a cloud or computer icon. */
  let {
    kind,
    size = "md",
    dim = false,
  }: {
    kind: AgentKind | "cloud" | "computer";
    size?: "sm" | "md";
    dim?: boolean;
  } = $props();
  const TILE: Record<AgentKind, AgentProvider | null> = {
    claude: "claude",
    codex: "codex",
    agy: "gemini",
    opencode: null,
  };
  const provider = $derived(
    kind === "cloud" || kind === "computer" ? null : TILE[kind],
  );
</script>

<span
  aria-hidden="true"
  class={cn(
    "flex shrink-0 items-center justify-center",
    size === "md" ? "size-8 rounded-lg text-sm" : "size-6 rounded-md text-xs",
    provider ? AGENT_TILES[provider] : "bg-muted text-foreground",
    dim && "opacity-50",
  )}
  >{#if provider}{agentMark(provider)}{:else}<Icon
      icon={kind === "cloud"
        ? "cloud-01"
        : kind === "computer"
          ? "app-laptop"
          : "monitor-01"}
      class={size === "md" ? "size-4" : "size-3.5"}
    />{/if}</span
>
