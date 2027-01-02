<script lang="ts" module>
  import type { RoomSummary } from "../home/model";

  const NO_ROOMS: readonly RoomSummary[] = [];
</script>

<script lang="ts">
  // The rooms you starred, pinned on the rail right under the Inbox's cube (Gui, 2026-12-15: "fixar salas no topo",
  // in place of the deco.chat app's three recent rooms). As many as you star, in the order you starred them; the
  // star on a room's header (FavoriteStar) or its menu adds and removes one. A computer only: the rail is not there
  // on a phone. The pointer resting on a tile (150 ms) opens a small list beside it with your threads of that room
  // only (not of every room), and a click goes straight to the thread. → on the focused tile opens it from the
  // keyboard, Esc closes it. Nothing moves under it.
  // The tiles are in a folder behind a star right after the cube (Gui, 2026-12-16, thread a189b013): a click on the
  // star opens or closes it, and the folder stays as you left it, per person on this browser (localStorage
  // "vb:pins-open:<email>"; open when never set). Closed: only the star.
  import { untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/cn";
  import RailButton from "../app-navigation/RailButton.svelte";
  import { railNames } from "../app-navigation/railNames";
  import { favoriteRooms } from "../home/model";
  import type { BrowserApplicationServices } from "./browser";
  import { createPinnedThreads } from "./pinnedThreads";
  import PinnedRoom from "./pins/PinnedRoom.svelte";
  import { Pins } from "./pins/pins.svelte";
  const props: {
    services: BrowserApplicationServices;
    ago: (ts: number) => string;
    /** The Inbox is the open place, a thread beside its list (AppNavigation). */
    inInbox?: boolean;
  } = $props();
  const { pinned, personal, application, t } = untrack(() => ({
    pinned: createPinnedThreads(props.services),
    personal: props.services.personal.state,
    application: props.services.state,
    t: props.services.t,
  }));
  // The rail with names (railNames.ts): the block is the rail's width, the star's row says "Salas fixadas" and each
  // room's row its name.
  const rooms = $derived(favoriteRooms(personal.current.me?.books ?? NO_ROOMS));
  const pins = new Pins(() => personal.current.me?.email ?? "", pinned);
  const toggle = () => pins.toggleFolder();
  const route = $derived(application.current.route);
  const here = () => (route.kind === "room" ? route.target : null);
  const isHere = (roomId: string) =>
    !props.inInbox && here()?.roomId === roomId;
  const thread = () => {
    const open = here();
    return open && `${open.roomId}/${open.thread || "main"}`;
  };
</script>

<!-- ponytail: no scroll of its own (it would clip the tiles' edge marks); the rail's list under it scrolls. Many stars
  push that list down. -->
{#if rooms.length}<div
    data-pinned-folder
    data-open={pins.folderOpen || undefined}
    class={cn(
      "flex shrink-0 flex-col rounded-[1.0625rem] transition-colors duration-200 ease-out max-md:hidden motion-reduce:transition-none",
      railNames.current ? "w-full items-stretch" : "w-12 items-center",
      pins.folderOpen ? "bg-sidebar-accent py-1.5" : "bg-transparent",
    )}
  >
    <RailButton
      label={t("Salas fixadas")}
      current={!pins.folderOpen && rooms.some((room) => isHere(room.id))}
      aria-expanded={pins.folderOpen}
      data-pinned-star
      name={railNames.current ? t("Salas fixadas") : undefined}
      muted
      onclick={toggle}
      ><Icon
        icon="star-01"
        fill={pins.folderOpen ? "currentColor" : "none"}
        class="size-5"
      /></RailButton
    >
    {#if pins.folderOpen}<div
        data-pinned-rooms
        role="list"
        aria-label={t("Salas fixadas")}
        class={cn(
          "mt-1.5 flex flex-col gap-1.5",
          railNames.current ? "items-stretch" : "items-center",
        )}
      >
        {#each rooms as room (room.id)}<PinnedRoom
            {room}
            services={props.services}
            {pinned}
            {pins}
            selected={isHere(room.id)}
            thread={thread()}
            named={railNames.current}
            ago={props.ago}
          />{/each}
      </div>{/if}
  </div>{/if}
