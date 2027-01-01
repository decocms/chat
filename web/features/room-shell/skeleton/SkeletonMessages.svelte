<script lang="ts" module>
  /** The widths of each message's name, text and second line. */
  const MESSAGES = [
    { name: "w-24", body: "w-3/5", more: "w-2/5" },
    { name: "w-32", body: "w-4/5", more: "" },
    { name: "w-20", body: "w-1/2", more: "" },
  ];
</script>

<script lang="ts">
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import { HEADER_PHONE_ICON, MESSAGE_AVATAR, MESSAGE_ROW } from "../shape";
  import RoomMark from "./RoomMark.svelte";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The chat on its way: the room's icon and name, "Carregando…", and the first messages. */
  let { view }: { view: RoomSkeletonView } = $props();
</script>

<div
  data-under-phone-bar={view.barOn ? "" : undefined}
  class={[
    "flex min-h-0 flex-1 flex-col overflow-hidden px-4 md:px-6",
    view.barOn && "max-md:pb-(--phone-bar)",
  ]}
>
  <div
    class="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center"
  >
    <RoomMark {view} size="size-12" square="rounded-xl" />
    <!-- The name's line is there before the name lands, so "Carregando…" does not move. -->
    <p class="m-0 min-h-6 max-w-full truncate text-base font-semibold">
      {view.title}
    </p>
    <p
      role="status"
      class="m-0 text-muted-foreground motion-safe:animate-pulse"
    >
      {view.t("Carregando…")}
    </p>
  </div>
  <!-- Messages as Message.svelte draws them: a 40px avatar, the name and time, the text (room-shell/shape.ts). Under the
       last one, the line that a loaded chat keeps there (24px, chat/presenceLine.ts) and the chat's own 24px. -->
  <div aria-hidden="true" class="flex flex-col gap-1 pb-12">
    {#each MESSAGES as { name, body, more } (name)}
      <!-- mt-5 pt-1: a message group's gap (chat/Message.svelte). -->
      <div class="mt-5 px-3 pt-1">
        <div class={MESSAGE_ROW}>
          <div class={MESSAGE_AVATAR}>
            <Skeleton class={HEADER_PHONE_ICON} />
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
            <span class="flex items-center gap-2"
              ><SkeletonLine width={name} height="h-3" /><SkeletonLine
                width="w-10"
                height="h-2.5"
              /></span
            >
            <SkeletonLine width={body} />
            {#if more}<SkeletonLine width={more} />{/if}
          </div>
        </div>
      </div>
    {/each}
  </div>
</div>
