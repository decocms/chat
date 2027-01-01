<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    NAV_ROW_TEXT,
    navRow,
    type NavRowVariant,
  } from "../../lib/components/navRow";
  import { opensInPlace } from "./linkClick";
  /**
   * One place to go in a list: a room, a DM or Home. The caller draws what
   * stands for it (`leading`: an avatar, an icon) and anything at its end
   * (`trailing`: a count); `meta` is one status line under the label. A plain
   * click opens it in place (`onopen`); a modified click follows the link.
   */
  let {
    href,
    label,
    meta,
    selected = false,
    faded = false,
    variant = "sidebar",
    leading,
    trailing,
    onopen,
  }: {
    href: string;
    label: string;
    meta?: string;
    selected?: boolean;
    /** Not started yet (a friend you haven't talked to). */
    faded?: boolean;
    variant?: NavRowVariant;
    leading: Snippet;
    trailing?: Snippet;
    onopen: () => void;
  } = $props();
  const look = () => navRow({ variant, faded });
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (opensInPlace(event)) onopen();
  };
</script>

<a
  {href}
  aria-current={selected ? "page" : undefined}
  class={look()}
  onclick={open}
  >{@render leading()}<span class="flex min-w-0 flex-1 flex-col"
    ><span class={NAV_ROW_TEXT[variant].label}>{label}</span>{#if meta}<span
        class={[
          NAV_ROW_TEXT[variant].meta,
          "font-normal text-muted-foreground",
        ]}>{meta}</span
      >{/if}</span
  >{@render trailing?.()}</a
>
