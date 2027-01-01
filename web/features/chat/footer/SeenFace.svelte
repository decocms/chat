<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import type { AgentRow } from "./footer";
  /** A row's face, 20px: a person's own avatar, or an agent's ✻ tile with its person in the corner, as the messages draw them. */
  let {
    email,
    agent,
    vb,
  }: { email: string; agent?: AgentRow; vb: ChatBridge } = $props();
</script>

{#if !agent}<Avatar
    subject={{ kind: "person", email, version: vb.avatarVersion(email) }}
    size="xs"
    data-avatar="person"
    class="size-5 shrink-0"
  />{:else}<span class="relative size-5 shrink-0"
    ><Avatar
      subject={{ kind: "agent", via: agent.kind || agent.who }}
      size="xs"
      tint
      class="size-5 text-[10px]"
    /><Avatar
      subject={{ kind: "person", email, version: vb.avatarVersion(email) }}
      size="3xs"
      data-avatar="person"
      class="absolute -right-1 -bottom-1 size-3 ring-[1.5px] ring-popover"
    /></span
  >{/if}
