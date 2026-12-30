<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { Snippet } from "svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { NavRowVariant } from "../../lib/components/navRow";
  import type { AvatarSize } from "../../lib/studio/avatar";
  import { homeText, type HomeLanguage } from "../home/copy";
  import {
    callText,
    roomIcon,
    roomStatus,
    targetHref,
    type DmEntry,
    type GroupEntry,
    type RoomSummary,
    type RoomTarget,
  } from "../home/model";
  import RoomRow from "./RoomRow.svelte";
  import type { RoomRow as Row } from "../../../shared/state/select";
  /**
   * A room as a row: its avatar with the rail's badges (unread, ✻, waits),
   * its name and, with `status`, its most pressing state as a line under it.
   * A DM passes `dm`: the other person's name and face stand for it
   * ("Você" reads `selfLabel`).
   */
  let {
    room,
    dm,
    group,
    selfLabel = "",
    news,
    waiting,
    now,
    lang,
    selected = false,
    faded = false,
    status = false,
    note,
    line,
    variant = "sidebar",
    online,
    children,
    trailing,
    onnavigate,
  }: {
    room: RoomSummary;
    dm?: DmEntry;
    /** A group conversation (MeBook.group): two of its people's faces stand for it (a group's Avatar). */
    group?: GroupEntry;
    selfLabel?: string;
    /** Who wrote since you read it (the state module's `roomRow`). */
    news: Row["news"];
    /** The red number here (the state module's `badge`, shared/state/select.ts). */
    waiting: number;
    now: number;
    lang: HomeLanguage;
    selected?: boolean;
    faded?: boolean;
    status?: boolean;
    /** The line under the name when nothing is going on (with `status`). */
    note?: string;
    /** A fixed line under the name (the phone's list: the newest message), in place of `status`. */
    line?: string;
    variant?: NavRowVariant;
    /** A DM: the other person has the app open (their dot on the avatar). Left out: no dot. */
    online?: boolean;
    children?: Snippet;
    /** At the row's end (the phone's list: when the newest message came). */
    trailing?: Snippet;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
  const title = $derived(
    dm ? (dm.self ? selfLabel : dm.name) : (room.title ?? "deco.chat"),
  );
  const presence = $derived(
    online === undefined
      ? null
      : {
          online,
          label: `${title} · ${homeText(lang, online ? "online" : "offline")}`,
        },
  );
  // The phone's chat list draws its StateBadge (waits and unread) as WhatsApp does, at the row's end (ChatList, InboxRow), not on the avatar.
  // A DM row has no left dot either: a DM with news already shows its red number in the rail (RailDm), two signals for one (Gimenes).
  // The sidebar's rows are small (like a room's epics); the phone's lists keep the big avatar, its home's the biggest.
  const AVATAR = {
    sidebar: "xs",
    list: "md",
    chats: "chat",
  } as const satisfies Record<NavRowVariant, AvatarSize>;
  const meta = $derived(
    line ??
      (status
        ? (roomStatus(room, news, waiting, now, lang)[0] ?? note)
        : // A DM shows the other person's email: names and photos can be anyone's (Gui #7256).
          dm && !dm.self && dm.name !== dm.email
          ? dm.email
          : undefined),
  );
</script>

<RoomRow
  href={targetHref({ roomId: room.id })}
  label={title}
  {meta}
  urgent={status && waiting > 0}
  {selected}
  {faded}
  {variant}
  {children}
  {trailing}
  onopen={() => onnavigate({ roomId: room.id })}
>
  {#snippet leading()}{#if group}<Avatar
        subject={{
          kind: "group",
          people: group.others,
          label: homeText(lang, "groupWith", {
            names: group.others.map((person) => person.name).join(", "),
          }),
        }}
        size={variant === "chats" ? "chat" : "sm"}
        surface={variant === "sidebar" ? "sidebar" : "background"}
      />{:else}<RoomAvatar
        size={AVATAR[variant]}
        {title}
        icon={roomIcon(room)}
        person={dm}
        {presence}
        {lang}
        surface={variant === "sidebar" ? "sidebar" : "background"}
        unread={selected || dm || variant === "chats" ? null : news}
        busy={(room.busy_until ?? 0) > now}
        waiting={variant === "chats" ? undefined : waiting}
        call={callText(room, lang) || null}
      />{/if}{/snippet}
</RoomRow>
