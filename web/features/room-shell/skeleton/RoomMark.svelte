<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The room's icon, or the other person's face. */
  let {
    view,
    size,
    square = "",
  }: {
    view: RoomSkeletonView;
    size: string;
    /** The corners of a room's icon; a face stays round. */
    square?: string;
  } = $props();
  const person = ({
    email,
    version,
  }: NonNullable<RoomSkeletonView["peer"]>) => ({
    kind: "person" as const,
    email,
    version,
  });
  const room = () => ({
    kind: "room" as const,
    title: view.title,
    picture: view.icon,
  });
</script>

{#if view.peer}<Avatar
    subject={person(view.peer)}
    size="xs"
    class={size}
  />{:else if view.title}<Avatar
    subject={room()}
    size="xs"
    class={[size, square].join(" ")}
  />{:else}<Skeleton
    class={["shrink-0 rounded-md", size, square].join(" ")}
  />{/if}
