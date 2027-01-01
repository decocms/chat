<script lang="ts">
  // One item of the phone's bar (PhoneBar): its icon over its label. Open (`active`): the icon filled, the label in
  // the foreground colour and the desktop rail's 24×3 bar under it (Gimenes, df22340d); else an outline, muted.
  // `icon: "cube"` is the smart Inbox's cube, grey and faded when not open (unless `vivid`). A number is the sidebar's red badge.
  import type { HTMLButtonAttributes } from "svelte/elements";
  import type { IconName } from "../../lib/studio/icons";
  import Icon from "../../lib/studio/Icon.svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { cn } from "../../lib/studio/cn";
  import StateBadge from "../waits/StateBadge.svelte";
  import VibeCube from "../home/VibeCube.svelte";
  import RailPill from "./RailPill.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  let {
    label,
    icon,
    face,
    pending = false,
    active = false,
    vivid = false,
    count = 0,
    t,
    class: className,
    ...rest
  }: Omit<HTMLButtonAttributes, "class" | "children"> & {
    label: string;
    icon: IconName | "cube";
    /** A person's face in place of the icon: the profile, the bar's last item on the home (Gimenes, df22340d msg 3388). */
    face?: { email: string; version: number | null | undefined };
    /** A placeholder where the face lands, while it loads. */
    pending?: boolean;
    active?: boolean;
    /** The cube keeps its colour when it is not open: a room's bar, where Inbox is a way out and never the open item. */
    vivid?: boolean;
    count?: number;
    /** For the number's screen-reader label (StateBadge). */
    t: (pt: string, vars?: Record<string, string | number>) => string;
    class?: string;
  } = $props();
</script>

<!-- One 24px box for the cube and the icons, so each number sits at the same place; one badge for every number,
    the sidebar's (StateBadge), so they have the same height and font (Gimenes, df22340d). -->
{#snippet picture()}<span
    class="relative flex size-6 items-center justify-center"
    >{#if face}<Avatar
        subject={{ kind: "person", email: face.email, version: face.version }}
        size="xs"
        aria-hidden="true"
      />{:else if pending}<Skeleton
        class="size-6 rounded-full"
      />{:else if icon === "cube"}<VibeCube
        size="xs"
        class={active || vivid ? undefined : "opacity-55 grayscale"}
      />{:else}<Icon
        {icon}
        size={24}
        fill={active ? "currentColor" : "none"}
        data-phone-bar-icon={active ? "filled" : "outline"}
      />{/if}{#if count}<span
        data-phone-bar-count
        class="absolute -top-1.5 -right-2.5 flex"
        ><StateBadge
          input={{ count }}
          {t}
          size="tray"
          surface="background"
          tooltip={false}
        /></span
      >{/if}</span
  >{/snippet}

<button
  type="button"
  aria-current={active ? "page" : undefined}
  {...rest}
  data-phone-bar-item={active ? "active" : ""}
  class={cn(
    "relative flex h-14 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent font-sans text-[11px] leading-4 font-medium outline-offset-[-4px] focus-visible:outline-2 focus-visible:outline-ring",
    active ? "text-foreground" : "text-muted-foreground",
    className,
  )}
  >{@render picture()}<span class="max-w-full truncate px-0.5">{label}</span
  ><RailPill
    state={active ? "selected" : "idle"}
    class="bottom-0.5 rounded-full"
  /></button
>
