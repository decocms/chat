<script lang="ts">
  import PersonAvatar from "./PersonAvatar.svelte";
  /**
   * A group conversation's face (src/rooms.ts openGroup): the first two other
   * people on the diagonal of the square a DM's face takes, the second over
   * the first with a ring in the surface's color (WhatsApp's and Slack's group
   * face). So a group row lines up with the DM rows next to it.
   */
  let {
    people,
    label,
    size = "sm",
    surface = "sidebar",
  }: {
    people: readonly { email: string; version?: number | null }[];
    /** What the face stands for, for a screen reader ("Grupo com Ana, Bia"). */
    label: string;
    /** xs: the desktop bar, 24px; sm: the DM list's 32px rows; base: the phone's Home rows, 40px (the Inbox's
     *  rows' size); chat: 56px. */
    size?: "xs" | "sm" | "base" | "chat";
    /** The color behind the face, for the ring between the two faces. */
    surface?: "sidebar" | "background";
  } = $props();
  const box = $derived(
    size === "chat"
      ? "size-14"
      : size === "base"
        ? "size-10"
        : size === "xs"
          ? "size-6"
          : "size-8",
  );
  const face = $derived(
    size === "chat"
      ? "base"
      : size === "base"
        ? "sm"
        : size === "xs"
          ? "2xs"
          : "xs",
  );
  const first = $derived(people[0]),
    second = $derived(people[1]);
</script>

<span
  role="img"
  aria-label={label}
  data-group-avatar
  class={["relative flex shrink-0", box]}
  >{#if first}<span class="absolute top-0 left-0 flex"
      ><PersonAvatar
        size={face}
        email={first.email}
        version={first.version}
      /></span
    >{/if}{#if second}<span
      class={[
        "absolute right-0 bottom-0 flex rounded-full ring-2",
        surface === "sidebar" ? "ring-sidebar" : "ring-background",
      ]}
      ><PersonAvatar
        size={face}
        email={second.email}
        version={second.version}
      /></span
    >{/if}</span
>
