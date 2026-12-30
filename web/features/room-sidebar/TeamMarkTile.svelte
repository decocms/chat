<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { cn } from "../../lib/studio/utils";
  import { MARK_DOT, type TeamMark } from "./teamMarks";
  /** An agent's tile with its status dot (green listening, amber working, gray off or offline): small in a person's
   *  chip in Equipe (`sm`, rings in the row's color), bigger in their agents' card (`md`, rings in the popover's). */
  let {
    mark,
    size,
    ring,
  }: {
    mark: TeamMark;
    size: "sm" | "md";
    /** The dot's ring when the tile sits on another surface (the card's lead block). */
    ring?: string;
  } = $props();
</script>

<span class="relative inline-flex shrink-0"
  ><Avatar
    subject={{ kind: "agent", via: mark.via }}
    size="xs"
    class={cn(
      size === "sm" ? "size-5 rounded-md text-[0.625rem]" : "size-7 text-xs",
      mark.state === "off" && "opacity-70",
    )}
  /><span
    aria-hidden="true"
    data-team-mark-dot={mark.state}
    class={cn(
      "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2",
      ring ??
        (size === "sm"
          ? "ring-background group-hover/member:ring-accent"
          : "ring-popover"),
      MARK_DOT[mark.state],
    )}
  ></span></span
>
