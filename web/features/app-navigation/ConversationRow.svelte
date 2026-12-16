<script lang="ts" module>
  import type { MeResult } from "../../../shared/schemas";
  import type { DmEntry, GroupEntry } from "../home/model";
  import { needsYouHere } from "../waits/model";
  import { unreadCount } from "../home/model";
  import { dmInbox } from "../room-sidebar/inbox";
  /** A DM or a group conversation, as one list row: what its row shows (dmInbox), from one place for the DM list
   *  (DmNav) and the Inbox's All / Unread (InboxNav, Gimenes #12814). `open`: the conversation on screen (no number). */
  export function conversationRow(
    me: MeResult | null | undefined,
    seen: Record<string, number>,
    conversation: { dm: DmEntry } | { group: GroupEntry },
    open: boolean,
    title: string,
  ) {
    const room =
      "dm" in conversation ? conversation.dm.room : conversation.group.room;
    return dmInbox(
      // @chat's own channel: who wrote is implied, as in any DM.
      "dm" in conversation && conversation.dm.email === "ai"
        ? { ...room, last_by: null }
        : room,
      me?.email ?? "",
      "dm" in conversation ? conversation.dm.name : title,
      needsYouHere(me, room.id),
      open ? null : unreadCount(room, seen[room.id] ?? 0),
      ...("group" in conversation ? [true] : []),
    );
  }
</script>

<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import InboxItem from "../room-sidebar/InboxRow.svelte";
  import { shortAgo } from "../room-sidebar/inbox";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { targetHref } from "../home/model";
  import { createApplicationCopy } from "../application/copy";
  /**
   * One DM or group conversation's row (DmNav's, Gimenes's WhatsApp-style list): its picture (a DM's person with
   * presence, a group's two faces), title, time, last line and number. DmNav and the Inbox's All / Unread draw the same
   * row (Gimenes #12814).
   */
  let {
    conversation,
    me,
    seen,
    online: onlineMap,
    now,
    selected,
    lang,
    onopen,
  }: {
    conversation: { dm: DmEntry } | { group: GroupEntry };
    me: MeResult | null | undefined;
    seen: Record<string, number>;
    online: Record<string, boolean>;
    now: number;
    selected: boolean;
    lang: HomeLanguage;
    onopen: () => void;
  } = $props();
  const room = $derived(
    "dm" in conversation ? conversation.dm.room : conversation.group.room,
  );
  const names = $derived(
    "group" in conversation
      ? conversation.group.others.map((person) => person.name).join(", ")
      : "",
  );
  const title = $derived(
    "dm" in conversation
      ? conversation.dm.self
        ? homeText(lang, "you")
        : conversation.dm.name
      : room.title || names,
  );
  // You are always online to yourself: this page is connected.
  const online = $derived(
    "dm" in conversation &&
      (conversation.dm.self || onlineMap[conversation.dm.email] === true),
  );
  const row = $derived(
    conversationRow(me, seen, conversation, selected, title),
  );
</script>

<InboxItem
  href={targetHref({ roomId: room.id })}
  {selected}
  {title}
  time={room.updated_at ? shortAgo(room.updated_at, now, lang === "en") : null}
  strong={row.strong}
  preview={row.preview}
  badge={row.badge}
  t={createApplicationCopy(lang)}
  labels={{ you: homeText(lang, "you") }}
  {onopen}
>
  {#snippet avatar()}{#if "dm" in conversation}<RoomAvatar
        size="sm"
        {title}
        person={conversation.dm}
        presence={conversation.dm.email === "ai"
          ? null
          : {
              online,
              label: `${title} · ${homeText(lang, online ? "online" : "offline")}`,
            }}
        {lang}
        surface="sidebar"
        unread={null}
        busy={false}
        call={null}
      />{:else}<Avatar
        subject={{
          kind: "group",
          people: conversation.group.others,
          label: homeText(lang, "groupWith", { names }),
        }}
        size="sm"
      />{/if}{/snippet}
</InboxItem>
