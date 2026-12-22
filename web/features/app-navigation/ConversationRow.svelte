<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import { roomRow } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  import { rowTitle, type ConversationEntry } from "../home/model";
  import { dmInbox } from "../room-sidebar/inbox";
  import Avatar from "../../lib/components/Avatar.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import InboxItem from "../room-sidebar/InboxRow.svelte";
  import { shortAgo } from "../room-sidebar/inbox";
  import type { RowShortcut } from "../room-sidebar/threadRow";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { targetHref } from "../home/model";
  import { createApplicationCopy } from "../application/copy";
  /**
   * One DM or group conversation's row (DmNav's, Gimenes's WhatsApp-style list): its picture (a DM's person with
   * presence, a group's two faces), title, time, last line and number. Bold, the number and the time are its row in
   * the state module (shared/state/select.ts `roomRow`), the same as every list's. DmNav and the Inbox's All / Unread draw the same
   * row (Gimenes #12814). The Inbox's pinned "chat" (ChatPinned) is this row too, with its own name, pin, line and
   * click passed in (Gimenes, deco.chat 38fcd452 msg 3126: one row component, one width).
   */
  let {
    conversation,
    title: named,
    href: link,
    pinned = null,
    fallback = null,
    shortcut = null,
    me,
    facts,
    online: onlineMap,
    now,
    selected,
    lang,
    onopen,
  }: {
    conversation: ConversationEntry;
    me: MeResult | null | undefined;
    /** The state module's facts: the row (`roomRow`; the selected one is open: its news are read). */
    facts: Facts;
    online: Record<string, boolean>;
    now: number;
    selected: boolean;
    lang: HomeLanguage;
    onopen: () => void;
    /** Its name, in place of the person's or the group's (the Inbox's "chat"). */
    title?: string;
    /** Where it links, in place of its room; null: a button, its click only (the Inbox's "chat" opens the Inbox). */
    href?: string | null;
    /** Pinned on top of its list (InboxRow `pinned`). */
    pinned?: string | null;
    /** Its line while nothing was written in it yet. */
    fallback?: string | null;
    /** Its keys in the Inbox's list (InboxRow `shortcut`). */
    shortcut?: RowShortcut | null;
  } = $props();
  const room = $derived(
    "dm" in conversation ? conversation.dm.room : conversation.group.room,
  );
  const names = $derived(
    "group" in conversation
      ? conversation.group.others.map((person) => person.name).join(", ")
      : "",
  );
  const title = $derived(named ?? rowTitle(room, conversation, lang));
  // You are always online to yourself: this page is connected.
  const online = $derived(
    "dm" in conversation &&
      (conversation.dm.self || onlineMap[conversation.dm.email] === true),
  );
  const row = $derived(roomRow(facts, room.id, selected ? room.id : null));
  const at = $derived(row?.at ?? room.updated_at ?? 0);
  const shown = $derived(
    dmInbox(
      // The chat channel: who wrote is implied, as in any DM.
      "dm" in conversation && conversation.dm.email === "ai"
        ? { ...room, last_by: null }
        : room,
      me?.email ?? "",
      {
        count: row?.red ?? 0,
        waits: (me?.waits ?? []).filter((wait) => wait.book_id === room.id),
      },
      row?.newCount ?? null,
      "group" in conversation,
    ),
  );
</script>

<InboxItem
  href={link === undefined
    ? targetHref({ roomId: room.id })
    : (link ?? undefined)}
  {pinned}
  {shortcut}
  {selected}
  {title}
  time={at ? shortAgo(at, now, lang === "en") : null}
  strong={!!row?.unread}
  preview={shown.preview ?? (fallback ? { text: fallback, who: null } : null)}
  badge={shown.badge}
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
