<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import { roomRow } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { createApplicationCopy } from "../application/copy";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { rowTitle, targetHref, type ConversationEntry } from "../home/model";
  import { shortAgo } from "../room-sidebar/inbox";
  import InboxItem from "../room-sidebar/InboxRow.svelte";
  import type { RowShortcut } from "../room-sidebar/threadRow";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import {
    conversationLine,
    conversationRoom,
    groupSubject,
    isOnline,
    presenceOf,
  } from "./dms/conversation";
  /**
   * One DM or group conversation's row (DmNav's, Gimenes's WhatsApp-style list): its picture (a DM's person with
   * presence, a group's two faces), title, time, last line and number. Bold, the number and the time are its row in
   * the state module (shared/state/select.ts `roomRow`), the same as every list's. DmNav and the Inbox's All / Unread draw the same
   * row (Gimenes #12814). The Inbox's pinned "chat" (ChatPinned) is this row too, with its own name, pin, line and
   * click passed in (Gimenes, deco.chat 38fcd452 msg 3126: one row component, one width).
   */
  const props: {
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
  const room = () => conversationRoom(props.conversation);
  const title = $derived(
    props.title ?? rowTitle(room(), props.conversation, props.lang),
  );
  const row = $derived(
    roomRow(props.facts, room().id, props.selected ? room().id : null),
  );
  const line = $derived(conversationLine(props.conversation, props.me, row));
  const href = () =>
    props.href === undefined
      ? targetHref({ roomId: room().id })
      : (props.href ?? undefined);
  const time = () => {
    const at = row?.at ?? room().updated_at ?? 0;
    return at ? shortAgo(at, props.now, props.lang === "en") : null;
  };
  const preview = () =>
    line.preview ??
    (props.fallback ? { text: props.fallback, who: null } : null);
  const presence = (email: string) =>
    presenceOf(
      email,
      title,
      isOnline(props.conversation, props.online),
      props.lang,
    );
</script>

<InboxItem
  href={href()}
  pinned={props.pinned}
  shortcut={props.shortcut}
  selected={props.selected}
  {title}
  time={time()}
  strong={!!row?.unread}
  preview={preview()}
  badge={line.badge}
  t={createApplicationCopy(props.lang)}
  labels={{ you: homeText(props.lang, "you") }}
  onopen={props.onopen}
>
  {#snippet avatar()}{#if "dm" in props.conversation}<RoomAvatar
        size="sm"
        {title}
        person={props.conversation.dm}
        presence={presence(props.conversation.dm.email)}
        lang={props.lang}
        surface="sidebar"
        unread={null}
        busy={false}
        call={null}
      />{:else}<Avatar
        subject={groupSubject(props.conversation.group, props.lang)}
        size="sm"
      />{/if}{/snippet}
</InboxItem>
