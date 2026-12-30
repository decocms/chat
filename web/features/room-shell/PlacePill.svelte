<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RoomTint } from "../home/api";
  import { placePill } from "../app-navigation/tints";
  import { shownRoomTint } from "../rooms/iconTint";
  import { readable } from "svelte/store";
  /**
   * Where you are, once, at the start of the top bar (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"): the
   * place's icon with a ring in its color and its name, and that color as a glow in the bar around it (thread de6d4ae9,
   * mock "B"). The Inbox (its cube, purple) or a room. A room's color is the member's pick, else the color stored with its icon (`tint`); with neither, the page
   * works it out once from the icon, or from the marble a room with no icon draws (rooms/iconTint.ts).
   */
  let {
    title,
    tint,
    guess,
    icon,
    round = false,
    class: className,
    ...rest
  }: {
    title: string;
    /** The known color: the member's pick or the icon's stored one. */
    tint: RoomTint;
    /** With no known color: the room's icon URL to read it from (null: the room's marble). None: no guess. */
    guess?: { icon: string | null } | undefined;
    icon: Snippet;
    /** The Inbox's cube: a round icon and ring. */
    round?: boolean;
    class?: string;
    [key: `data-${string}`]: string | undefined;
  } = $props();
  const tintStore = $derived(
    guess ? shownRoomTint(tint, { title, icon: guess.icon }) : readable(tint),
  );
  const shown = $derived($tintStore);
  const look = $derived(placePill(shown));
</script>

<span
  {...rest}
  data-place-pill
  data-place-tint={shown ?? undefined}
  class={[
    "relative flex h-8 max-w-56 min-w-0 items-center gap-2 rounded-[10px] pr-2.5 pl-1.5 text-sm font-semibold text-foreground",
    className,
  ]}
  >{#if look.glow}<!-- Centred on the icon, behind the bar's content. The bar clips it. --><span
      aria-hidden="true"
      data-place-glow
      class={[
        "pointer-events-none absolute top-1/2 left-4 -z-10 h-55 w-190 -translate-x-1/2 -translate-y-1/2 bg-radial-[closest-side] to-transparent",
        look.glow,
      ]}
    ></span>{/if}<span
    class={[
      "flex size-5 shrink-0 items-center justify-center outline-offset-2 [&>*]:size-5!",
      round
        ? "rounded-full [&>*]:rounded-full!"
        : "rounded-md [&>*]:rounded-md! [&_[data-room-cover]]:size-5! [&_[data-room-cover]]:rounded-md!",
      look.ring,
    ]}>{@render icon()}</span
  ><span data-place-name class="min-w-0 truncate">{title}</span></span
>
