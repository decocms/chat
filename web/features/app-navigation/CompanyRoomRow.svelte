<script lang="ts">
  import type { Snippet } from "svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { roomIconUrl } from "../../../shared/avatar";
  import { cn } from "../../lib/studio/utils";
  import type { HomeLanguage } from "../home/copy";
  import type { OrgRoom } from "../../../shared/schemas";
  /** One room open to your company: its tile, title and who opened it, and its action at the right. "Salas da
   * empresa" (CompanyRooms) and the onboarding's rooms step draw the same row. */
  let {
    room,
    lang,
    sub,
    failed = "",
    hover = false,
    badge,
    action,
  }: {
    room: OrgRoom;
    lang: HomeLanguage;
    /** The line under the title. */
    sub: string;
    /** Why the last join failed, in place of nothing (an alert under `sub`). */
    failed?: string;
    /** The row lights up under the pointer. */
    hover?: boolean;
    /** After the title (the "Nova" pill). */
    badge?: Snippet;
    action: Snippet;
  } = $props();
</script>

<li
  data-company-room={room.id}
  class={cn(
    "flex min-h-14 min-w-0 items-center gap-3 rounded-lg px-2 py-2.5",
    hover && "transition-colors hover:bg-accent",
  )}
>
  <RoomAvatar
    size="sm"
    title={room.title}
    icon={roomIconUrl(room.id, room.icon)}
    {lang}
    surface="background"
  />
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="flex min-w-0 items-center gap-1.5"
      ><span class="truncate text-sm font-medium">{room.title}</span
      >{@render badge?.()}</span
    >
    <span class="truncate text-xs leading-4 text-muted-foreground">{sub}</span>
    {#if failed}<span
        role="alert"
        class="text-xs leading-4 text-destructive-text">{failed}</span
      >{/if}
  </span>
  {@render action()}
</li>
