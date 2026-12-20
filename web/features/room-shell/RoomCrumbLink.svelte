<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes } from "svelte/elements";
  import { backLink } from "../navigation/back";
  import { targetHref } from "../home/model";
  /**
   * The room in a thread's top bar: a link to the room's main thread. The same link on a computer (the room's icon and
   * name in the crumb, RoomBarTitle) and on a phone (the room's icon, RoomHeader; Gimenes, deco.chat msg 4039). It
   * opens the room through the app's router, so a new history entry: Back goes to the thread again. When the page
   * before is the room's main thread, a plain click pops it instead (backLink). Beside the Home's list (`list`) it is
   * always the link.
   */
  let {
    roomId,
    list = false,
    class: className,
    children,
    ...rest
  }: {
    roomId: string;
    list?: boolean;
    class?: string;
    children: Snippet;
  } & Omit<
    HTMLAnchorAttributes,
    "href" | "onclick" | "class" | "children"
  > = $props();
</script>

<a
  {...rest}
  data-nav
  href={targetHref({ roomId })}
  onclick={(event) => {
    if (!list) backLink(event);
  }}
  class={[
    "cursor-pointer no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring",
    className,
  ]}>{@render children()}</a
>
