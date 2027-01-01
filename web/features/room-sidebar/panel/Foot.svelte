<script lang="ts">
  import type { SidebarProps } from "../../../app/sidebar";
  import UserCenter from "../../user-center/UserCenter.svelte";
  import AgentPresenceRows from "../AgentPresenceRows.svelte";
  /** Desktop: your Claude, then you (the account menu), at the foot of the sidebar; you're not in People. */
  let { at }: { at: SidebarProps } = $props();
  const NOBODY = { agents: [], sandboxes: [] };
</script>

<UserCenter above={at.callPanel ? above : undefined}>
  {#if at.footer}{@render at.footer(selfRows)}{:else}{@render selfRows()}{/if}
</UserCenter>
{#snippet above()}{@render at.callPanel?.()}{/snippet}
<!-- Your own agents (context, ✻), right under your agent. -->
{#snippet selfRows()}<div class="px-1.5 empty:hidden">
    <AgentPresenceRows
      presence={at.presence ?? NOBODY}
      email={at.room.me}
      me={at.room.me}
      t={at.vb.t}
      name={at.vb.name}
      ago={at.vb.ago}
      locale={at.locale}
    />
  </div>{/snippet}
