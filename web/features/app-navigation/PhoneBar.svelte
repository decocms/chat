<script lang="ts">
  // The phone's one bar at the foot (Gimenes, df22340d msg 2985: "o mesmo componente overall para essas barras e
  // ícones"): the home's and the smart Inbox's tabs (PhoneTabs) and a thread's bar (RoomHeader) are this bar with
  // PhoneBarItem buttons in it. Same height, padding and look; the open item is filled with the rail's bar under it.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "../../lib/studio/cn";
  import { PILL_TABS } from "../phone-bar/look";
  let {
    pill = false,
    class: className,
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "class" | "children"> & {
    class?: string;
    /** It floats over the page, as the room's bar of the flag `phone_bar` (phone-bar/look.ts). */
    pill?: boolean;
    children: Snippet;
  } = $props();
</script>

<nav
  data-phone-bar
  {...rest}
  class={cn(
    pill
      ? PILL_TABS
      : "fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background pt-0.5 pb-[env(safe-area-inset-bottom)] md:hidden",
    className,
  )}
>
  {@render children()}
</nav>
