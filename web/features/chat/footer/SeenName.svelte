<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { nameParts, type AgentRow } from "./footer";
  /** A row's name: a person's own; an agent's, and whose agent it is, muted ("claude-3 de Ana", "Ana's claude-3"). */
  let {
    email,
    agent,
    vb,
  }: { email: string; agent?: AgentRow; vb: ChatBridge } = $props();
  const name = $derived(agent && nameParts(vb, agent));
</script>

<span class="min-w-0 flex-1 break-words"
  >{#if !name}{vb.name(email)}{:else}{#if name.before.trim()}<span
        data-reader-owner
        class="text-muted-foreground">{name.before}</span
      >{/if}{name.agent}{#if name.after.trim()}<span
        data-reader-owner
        class="text-muted-foreground">{name.after}</span
      >{/if}{/if}</span
>
