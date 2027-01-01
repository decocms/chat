<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes } from "svelte/elements";
  import { targetHref } from "../home/model";
  /**
   * The room in a thread's top bar: a link that opens the room as a tap on a room in your list does, on its threads
   * list (`?threads=1`; Gimenes, deco.chat msg 4096). The same link on a computer (the room's icon and name in the
   * crumb, RoomBarTitle) and on a phone (the room's icon, RoomHeader; msg 4039). The app's router opens it as a new
   * history entry, so Back goes to the thread again.
   */
  let {
    roomId,
    class: className,
    children,
    ...rest
  }: {
    roomId: string;
    class?: string;
    children: Snippet;
  } & Omit<
    HTMLAnchorAttributes,
    "href" | "onclick" | "class" | "children"
  > = $props();
  const roomHref = () => targetHref({ roomId, threads: true });
</script>

<a
  {...rest}
  data-nav
  href={roomHref()}
  class={[
    "cursor-pointer no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring",
    className,
  ]}>{@render children()}</a
>
