<script lang="ts">
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { HEADER_PHONE_ICON, MESSAGE_AVATAR, MESSAGE_ROW } from "./shape";
</script>

<!-- Messages that are on their way, in a room that loads (RoomSkeleton) and in a thread whose new messages this device
     does not have yet (chat/Chat.svelte). As Message.svelte draws them: a 40px avatar, the name and time, the text
     (shape.ts). -->
{#each [["w-24", "w-3/5", "w-2/5"], ["w-32", "w-4/5", ""], ["w-20", "w-1/2", ""]] as [name, body, more] (name)}
  <!-- mt-5 pt-1: a message group's gap (chat/Message.svelte). -->
  <div class="mt-5 px-3 pt-1">
    <div class={MESSAGE_ROW}>
      <div class={MESSAGE_AVATAR}>
        <Skeleton class={HEADER_PHONE_ICON} />
      </div>
      <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        <span class="flex items-center gap-2"
          ><Skeleton class={["h-3 rounded-full", name].join(" ")} /><Skeleton
            class="h-2.5 w-10 rounded-full"
          /></span
        >
        <Skeleton class={["h-3 rounded-full", body].join(" ")} />
        {#if more}<Skeleton class={["h-3 rounded-full", more].join(" ")} />{/if}
      </div>
    </div>
  </div>
{/each}
