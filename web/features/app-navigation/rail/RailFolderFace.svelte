<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { HomeLanguage } from "../../home/copy";
  import { roomIcon, type RoomSummary } from "../../home/model";
  import CallBadge from "../../rooms/CallBadge.svelte";
  import { RAIL_COUNT_AT } from "../../rooms/railBadges";
  import StateBadge from "../../waits/StateBadge.svelte";
  import type { folderLook } from "./folderLook";
  import type { RailFolder } from "../railFolders";
  import RailPill from "../RailPill.svelte";
  import { knownTint, tintText } from "../tints";
  /** A folder's tile: open, the folder icon in its color; closed, its first rooms' icons with what waits in them. */
  let {
    folder,
    rooms,
    open,
    lang,
    look,
  }: {
    folder: RailFolder;
    rooms: readonly RoomSummary[];
    open: boolean;
    lang: HomeLanguage;
    look: ReturnType<typeof folderLook>;
  } = $props();
</script>

<RailPill state={look.pill} />
{#if open}<Icon
    icon="folder"
    class={cn("pointer-events-none size-5", tintText(knownTint(folder.tint)))}
  />{:else}<span
    data-rail-folder-icons
    class="pointer-events-none grid grid-cols-2 grid-rows-2 gap-0.5 p-1"
    >{#each rooms.slice(0, 4) as room (room.id)}<Avatar
        subject={{
          kind: "room",
          title: room.title ?? "deco.chat",
          picture: roomIcon(room),
        }}
        size="3xs"
        class="size-[0.8125rem] rounded-xs"
      />{/each}</span
  >
  <StateBadge
    input={{ count: look.waiting }}
    {lang}
    size="tray"
    class={RAIL_COUNT_AT}
  />
  {#if look.call}<CallBadge label={look.call} corner="top" />{/if}{/if}
