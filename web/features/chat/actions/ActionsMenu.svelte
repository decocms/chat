<script lang="ts">
  import { studioType } from "../../../lib/components/type";
  import { cn } from "../../../lib/studio/cn";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { MessageActing } from "./controller.svelte";
  import MenuGroup from "./MenuGroup.svelte";
  import MoreButton from "./MoreButton.svelte";
  /** ⋯: every action that the bar does not have, like Discord's message menu. */
  let {
    acting,
    messageId,
    vb,
  }: { acting: MessageActing; messageId: number; vb: ChatBridge } = $props();
</script>

<DropdownMenu bind:open={() => acting.menuOpen, acting.setMenuOpen}>
  <DropdownMenuTrigger>
    {#snippet child({ props })}<MoreButton
        trigger={props}
        {messageId}
        copied={acting.copiedInMenu}
        {vb}
      />{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    align="end"
    sideOffset={6}
    data-message-menu={messageId}
    class={cn(studioType, "w-56")}
  >
    {#each acting.groups as group, i (group.key)}<MenuGroup
        actions={group.actions}
        divided={i > 0}
      />{/each}
  </DropdownMenuContent>
</DropdownMenu>
