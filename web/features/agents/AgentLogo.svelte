<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import { FOOT_FACE } from "./footShape";
  import type { AgentKind } from "../../../shared/agentKinds";
  /** An agent's tile by its kind (the shared Avatar, so it matches the chat and the @ list), or a cloud or
   *  computer icon. */
  let {
    kind,
    url,
    size = "md",
    dim = false,
  }: {
    kind: AgentKind | "cloud" | "computer";
    /** The agent's own picture, when it has one. */
    url?: string;
    size?: "sm" | "md";
    dim?: boolean;
  } = $props();
</script>

{#if kind === "cloud" || kind === "computer"}<span
    aria-hidden="true"
    data-avatar="agent"
    class={cn(
      "flex shrink-0 items-center justify-center bg-muted text-foreground",
      size === "md" ? cn(FOOT_FACE, "text-sm") : "size-6 rounded-md text-xs",
      dim && "opacity-50",
    )}
    ><Icon
      icon={kind === "cloud" ? "cloud-01" : "app-laptop"}
      class={size === "md" ? "size-4" : "size-3.5"}
    /></span
  >{:else}<Avatar
    subject={{ kind: "agent", via: kind, picture: url }}
    size={size === "md" ? "sm" : "xs"}
    class={cn(
      size === "md" ? cn(FOOT_FACE, "text-sm") : "rounded-md text-xs",
      dim && "opacity-50",
    )}
  />{/if}
