<script lang="ts" module>
  import type { AvatarSize } from "../../lib/studio/avatar";
  import type { HomeLanguage } from "../home/copy";

  type RoomAvatarProps = {
    title: string;
    /** The room's icon URL, if it has one. */
    icon?: string | null;
    lang: HomeLanguage;
    /** "md" when absent. */
    size?: AvatarSize;
    /** The color behind it; the sidebar's when absent. */
    surface?: "sidebar" | "background";
    /** Who wrote since you last looked: a person or only agents. The rail passes null: its RailPill draws it. */
    unread?: "human" | "agent" | null;
    /** An agent is working in the room. */
    busy?: boolean;
    /** The red number here (the state module's `badge`, shared/state/select.ts). */
    waiting?: number;
    /** A DM: the other person (you in "Você") drawn as a person's Avatar, not a room's tile. */
    person?: { email: string; version?: number | null } | null;
    /** A DM's person: their online dot, and what it says ("Name · Online"). */
    presence?: { online: boolean; label: string } | null;
    /** A call is on here: what the badge says ("Na call: Ana, Bia"). Null: no call. */
    call?: string | null;
    /** A rail tile: the red number bottom right and the speaker top right, both inside the corner. */
    rail?: boolean;
    class?: string;
  };
</script>

<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import PresenceDot from "../../lib/components/PresenceDot.svelte";
  import { cn } from "../../lib/studio/cn";
  import StateBadge from "../waits/StateBadge.svelte";
  import CallBadge from "./CallBadge.svelte";
  import { RAIL_COUNT_AT } from "./railBadges";
  import { homeText } from "../home/copy";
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
  const props: RoomAvatarProps = $props();
  const size = () => props.size ?? "md";
  const surface = () => props.surface ?? "sidebar";
  const text = (key: Parameters<typeof homeText>[1]) =>
    homeText(props.lang, key);
  // Static class names, so Tailwind sees every one.
  const ring = () =>
    surface() === "sidebar" ? "ring-sidebar" : "ring-background";
  const fill = () => (surface() === "sidebar" ? "bg-sidebar" : "bg-background");
</script>

<span
  data-room-avatar={size()}
  class={cn("relative inline-flex shrink-0", props.class)}
>
  {#if props.person}<Avatar
      subject={{
        kind: "person",
        email: props.person.email,
        version: props.person.version,
      }}
      size={size()}
      aria-hidden="true"
      data-room-cover="person"
    />{:else}<Avatar
      subject={{ kind: "room", title: props.title, picture: props.icon }}
      size={size()}
      data-room-cover={props.icon ? "icon" : "marble"}
    />{/if}
  <!-- New messages: a dot without a number on the left edge, where the rail draws its RailPill. -->
  {#if props.unread}<span
      role="img"
      aria-label={text(props.unread === "human" ? "newHuman" : "newAgent")}
      data-room-badge={`unread-${props.unread}`}
      class={cn(
        "absolute top-1/2 -left-1.5 size-2 -translate-y-1/2 rounded-full ring-2",
        props.unread === "human" ? "bg-foreground" : "bg-muted-foreground",
        ring(),
      )}
    ></span>{/if}
  {#if props.busy}<span
      role="img"
      aria-label={text("busy")}
      data-room-badge="busy"
      class={cn(
        "absolute -bottom-1.5 -left-1.5 flex size-4 items-center justify-center rounded-full text-xs leading-none text-agent-claude motion-safe:animate-spin",
        fill(),
      )}>✻</span
    >{/if}
  {#if props.call}<CallBadge
      label={props.call}
      surface={surface()}
      corner={props.rail ? "top" : "bottom"}
    />{:else if props.presence}<PresenceDot
      online={props.presence.online}
      label={props.presence.label}
      class={ring()}
    />{/if}
  <StateBadge
    input={{ count: props.waiting ?? 0 }}
    lang={props.lang}
    size="tray"
    surface={surface()}
    class={props.rail ? RAIL_COUNT_AT : "absolute -top-1.5 -right-1.5"}
  />
</span>
