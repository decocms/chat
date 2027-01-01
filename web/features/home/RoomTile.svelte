<script lang="ts">
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { AvatarSize } from "../../lib/studio/avatar";
  import {
    roomIcon,
    roomStatus,
    targetHref,
    type RoomSummary,
    type RoomTarget,
  } from "./model";
  import type { HomeLanguage } from "./copy";
  import { opensElsewhere } from "./link";
  import type { RoomRow } from "../../../shared/state/select";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  /** A room in the home grid: the same RoomAvatar as the rail, with its name under it. */
  const props: {
    room: RoomSummary;
    lang: HomeLanguage;
    now: number;
    /** Who wrote since you read it (the state module's `roomRow`). */
    news?: RoomRow["news"];
    /** The red number here (the state module's `badge`, shared/state/select.ts). */
    waiting?: number;
    size?: AvatarSize;
    onnavigate: (target: RoomTarget) => void;
    /** Opens the room's menu (a right-click, a long press, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
  } = $props();
  const title = $derived(props.room.title ?? "deco.chat");
  const busy = $derived((props.room.busy_until ?? 0) > props.now);
  const news = () => props.news ?? null;
  const waiting = () => props.waiting ?? 0;
  // The same words, in the same order, as the rail's tooltip.
  const description = () =>
    [
      title,
      ...roomStatus(props.room, news(), waiting(), props.now, props.lang),
    ].join(" · ");
  const target = (): RoomTarget => ({ roomId: props.room.id });
  const href = () => targetHref(target());
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    props.onmenu?.(props.room.id, trigger, point);
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (
      !event.currentTarget.isConnected ||
      opensElsewhere(event) ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    props.onnavigate(target());
  };
</script>

<article
  data-room-id={props.room.id}
  class="min-w-0"
  use:roomMenuTrigger={props.onmenu ? openMenu : undefined}
>
  <Tooltip
    ><TooltipTrigger
      >{#snippet child({ props: trigger })}<a
          {...trigger}
          href={href()}
          aria-label={description()}
          class="flex min-w-0 flex-col items-center gap-1.5 rounded-control p-1 text-foreground no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={open}
          ><RoomAvatar
            {title}
            icon={roomIcon(props.room)}
            lang={props.lang}
            size={props.size ?? "md"}
            surface="background"
            unread={news()}
            {busy}
            waiting={waiting()}
          /><span class="w-full truncate text-center text-xs leading-4"
            >{title}</span
          ></a
        >{/snippet}</TooltipTrigger
    ><TooltipContent side="bottom" sideOffset={4} collisionPadding={8}
      >{title}</TooltipContent
    ></Tooltip
  >
</article>
