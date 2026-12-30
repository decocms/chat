<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RoomTint } from "../home/api";
  import { placePill } from "../app-navigation/tints";
  import { guessIconTint, marbleTint } from "../rooms/iconTint";
  /**
   * Where you are, once, at the start of the top bar (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"): the
   * place's icon with a ring in its color and its name, on a wash of that color. The Inbox (its cube, purple) or a
   * room. A room's color is the member's pick, else the color stored with its icon (`tint`); with neither, the page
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
  let guessed = $state<RoomTint>(null);
  $effect(() => {
    if (tint || !guess) {
      guessed = null;
      return;
    }
    const url = guess.icon;
    if (!url) {
      guessed = marbleTint(title);
      return;
    }
    let live = true;
    void guessIconTint(url).then((value) => {
      if (live) guessed = value;
    });
    return () => (live = false);
  });
  const shown = $derived(tint ?? guessed);
  const look = $derived(placePill(shown));
</script>

<span
  {...rest}
  data-place-pill
  data-place-tint={shown ?? undefined}
  class={[
    "flex h-8 max-w-56 min-w-0 shrink-0 items-center gap-2 rounded-[10px] pr-2.5 pl-1.5 text-sm font-semibold text-foreground",
    look.wash,
    className,
  ]}
  ><span
    class={[
      "flex size-5 shrink-0 items-center justify-center outline-offset-2 [&>*]:size-5!",
      round
        ? "rounded-full [&>*]:rounded-full!"
        : "rounded-md [&>*]:rounded-md! [&_[data-room-cover]]:size-5! [&_[data-room-cover]]:rounded-md!",
      look.ring,
    ]}>{@render icon()}</span
  ><span data-place-name class="min-w-0 truncate">{title}</span></span
>
