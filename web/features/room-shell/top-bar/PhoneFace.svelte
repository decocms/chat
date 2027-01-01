<script lang="ts">
  import { untrack } from "svelte";
  import { CHANNEL_NAME } from "../../../../shared/dm";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { roomAvatarVersion } from "../../room-scope/model";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import RoomCrumbLink from "../RoomCrumbLink.svelte";
  import type { HeaderPlace } from "./place.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  /** The picture before a phone's title. */
  const {
    place,
    icon,
    linked,
    services,
    lang,
    t,
  }: {
    place: HeaderPlace;
    icon: string | undefined;
    /** A room's thread: the picture opens the room's threads. */
    linked: boolean;
    services: RoomHeaderProps["presentation"]["services"];
    lang: "pt" | "en";
    t: Translate;
  } = $props();
  const personal = untrack(() => services.personal.state);
  const { room, peer } = $derived(place);
  const title = $derived(room.book.title);
  const face = (email: string) => ({
    email,
    version: roomAvatarVersion(room, personal.current.me, email),
  });
  const group = $derived({
    kind: "group" as const,
    people: room.members.filter((email) => email !== room.me).map(face),
    label: title ?? "",
  });
</script>

{#if place.soloMain}<!-- The Inbox, "chat": chat's own picture. --><RoomAvatar
    title={CHANNEL_NAME}
    icon={null}
    person={{ email: "ai" }}
    {lang}
    surface="background"
  />{:else if place.group}<!-- A group conversation: two of its people's faces. --><Avatar
    subject={group}
    size="sm"
    surface="background"
  />{:else if peer}<!-- A DM: the person's face beside their name. --><RoomAvatar
    {title}
    {icon}
    person={face(peer)}
    {lang}
    surface="background"
  />{:else if linked}<!-- A room's thread: the room's icon opens the room on its threads list, the
    same link as the computer's crumb (RoomCrumbLink; Gimenes, deco.chat msgs 4039, 4096). ← stays the history's
    back. A 44 px hit area around the 36 px icon. --><RoomCrumbLink
    roomId={room.id}
    data-phone-room-link
    aria-label={t("Abrir os threads de {name}", { name: title ?? "" })}
    class="relative flex shrink-0 rounded-xl after:absolute after:-inset-1 after:content-[''] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    ><RoomAvatar {title} {icon} {lang} surface="background" /></RoomCrumbLink
  >{:else}<!-- A room: its icon beside the name, in a thread too (Gimenes #6052). --><RoomAvatar
    {title}
    {icon}
    {lang}
    surface="background"
  />{/if}
