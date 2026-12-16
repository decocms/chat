<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import PresenceDot from "../../lib/components/PresenceDot.svelte";
  import type { AvatarSize } from "../../lib/studio/avatar";
  import { cn } from "../../lib/studio/utils";
  import StateBadge from "../waits/StateBadge.svelte";
  import { NOTHING_HERE, type NeedsYouHere } from "../waits/model";
  import VibeCube from "../home/VibeCube.svelte";
  import CallBadge from "./CallBadge.svelte";
  import { RAIL_COUNT_AT } from "./railBadges";
  import { homeText, type HomeLanguage } from "../home/copy";
  /**
   * A room's avatar: its icon (or the marble its title draws) and three signals
   * around it, each with one meaning and one place. Top right, the only number:
   * what waits on you (StateBadge). Left edge, a dot without a number: new
   * messages (strong when a person wrote, muted when only agents did). Bottom
   * left, the ✻: an agent works here. Bottom right, the green speaker: a call
   * is on (it takes the place of a DM's online dot). With `rail` (like
   * Discord's rail): the red number always inside the bottom right corner and
   * the speaker inside the top right, both smaller (railBadges.ts). Controlled: every state comes in as a
   * prop, so the rail, the phone list and the home grid draw the same thing
   * from the same data. `surface` is the colour behind it, which the badges
   * ring themselves with.
   */
  let {
    title,
    icon,
    lang,
    size = "md",
    surface = "sidebar",
    unread = null,
    busy = false,
    waiting = NOTHING_HERE,
    person = null,
    presence = null,
    call = null,
    rail = false,
    class: className,
  }: {
    title: string;
    /** The room's icon URL, if it has one. */
    icon?: string | null;
    lang: HomeLanguage;
    size?: AvatarSize;
    surface?: "sidebar" | "background";
    /** Who wrote since you last looked: a person or only agents. The rail passes null: its RailPill draws it. */
    unread?: "human" | "agent" | null;
    /** An agent is working in the room. */
    busy?: boolean;
    /** What waits on you here (waits/model.ts needsYouHere): its StateBadge. */
    waiting?: NeedsYouHere;
    /** A DM: the other person (you in "Você") drawn as a person's Avatar, not a room's tile. */
    person?: { email: string; version?: number | null } | null;
    /** A DM's person: their online dot, and what it says ("Name · Online"). */
    presence?: { online: boolean; label: string } | null;
    /** A call is on here: what the badge says ("Na call: Ana, Bia"). Null: no call. */
    call?: string | null;
    /** A rail tile: the red number bottom right and the speaker top right, both inside the corner. */
    rail?: boolean;
    class?: string;
  } = $props();
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  // Static class names, so Tailwind sees every one.
  const ring = $derived(
    surface === "sidebar" ? "ring-sidebar" : "ring-background",
  );
  // The cube has the sizes of the list (sm) and of the headers (xs, sm, base).
  const CUBE_SIZE: Partial<Record<AvatarSize, "2xs" | "xs" | "sm" | "base">> = {
    "2xs": "2xs",
    xs: "xs",
    sm: "sm",
    md: "sm",
    base: "base",
  };
  const fill = $derived(surface === "sidebar" ? "bg-sidebar" : "bg-background");
</script>

<span
  data-room-avatar={size}
  class={cn("relative inline-flex shrink-0", className)}
>
  {#if person?.email === "ai"}<!-- The @chat channel (src/chatChannel.ts): the app's cube, as beside its messages. --><VibeCube
      size={CUBE_SIZE[size] ?? "sm"}
    />{:else if person}<Avatar
      subject={{ kind: "person", email: person.email, version: person.version }}
      {size}
      aria-hidden="true"
      data-room-cover="person"
    />{:else}<Avatar
      subject={{ kind: "room", title, picture: icon }}
      {size}
      data-room-cover={icon ? "icon" : "marble"}
    />{/if}
  <!-- New messages: a dot without a number on the left edge, where the rail draws its RailPill. -->
  {#if unread}<span
      role="img"
      aria-label={text(unread === "human" ? "newHuman" : "newAgent")}
      data-room-badge={`unread-${unread}`}
      class={cn(
        "absolute top-1/2 -left-1.5 size-2 -translate-y-1/2 rounded-full ring-2",
        unread === "human" ? "bg-foreground" : "bg-muted-foreground",
        ring,
      )}
    ></span>{/if}
  {#if busy}<span
      role="img"
      aria-label={text("busy")}
      data-room-badge="busy"
      class={cn(
        "absolute -bottom-1.5 -left-1.5 flex size-4 items-center justify-center rounded-full text-xs leading-none text-agent-claude motion-safe:animate-spin",
        fill,
      )}>✻</span
    >{/if}
  {#if call}<CallBadge
      label={call}
      {surface}
      corner={rail ? "top" : "bottom"}
    />{:else if presence}<PresenceDot
      online={presence.online}
      label={presence.label}
      class={ring}
    />{/if}
  <StateBadge
    input={waiting}
    {lang}
    size="tray"
    {surface}
    class={rail ? RAIL_COUNT_AT : "absolute -top-1.5 -right-1.5"}
  />
</span>
