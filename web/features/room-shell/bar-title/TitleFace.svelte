<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import type { SidebarBridge } from "../../../app/sidebar";
  import Avatar from "../../../lib/components/Avatar.svelte";
  /** The face before the title of a conversation: the person of a DM, or the people of a group. */
  let {
    person,
    room,
    vb,
  }: {
    /** The other person of the DM; undefined: a group. */
    person: string | undefined;
    room: Room;
    vb: Pick<SidebarBridge, "avatarVersion">;
  } = $props();
  const face = (email: string) => ({ email, version: vb.avatarVersion(email) });
  const group = () => ({
    kind: "group" as const,
    people: room.members.filter((email) => email !== room.me).map(face),
    label: room.book.title ?? "",
  });
  const one = (email: string) => ({ kind: "person" as const, ...face(email) });
</script>

{#if person === undefined}<Avatar
    subject={group()}
    size="xs"
    surface="background"
  />{:else}<Avatar subject={one(person)} size="xs" class="size-6" />{/if}
