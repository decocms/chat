<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import { CHANNEL_NAME } from "../../../shared/dm";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import InboxItem from "../room-sidebar/InboxRow.svelte";
  import { shortAgo } from "../room-sidebar/inbox";
  import { chatChannelRow, unreadCount } from "../home/model";
  import { createApplicationCopy } from "../application/copy";
  import { homeText } from "../home/copy";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import { countsOf, roomNeedsYou } from "../waits/model";
  /**
   * "chat" pinned on top of the sidebar's two tabs, Pra você and DMs (mock chat-inbox-v3, item 4): the Inbox is this
   * one conversation (the smart Inbox's room, with chat's notices copied in, src/smartInbox.ts mirrorChannel). Its line
   * and its red dot come from the chat channel's row of /api/me (the notices are written there); with no notice yet, what
   * the Inbox holds. A click opens the Inbox, as the rail's cube does.
   */
  let {
    me,
    seen,
    selected,
    lang,
    now,
    onmenu,
    onopen,
  }: {
    me: MeResult | null | undefined;
    seen: Record<string, number>;
    /** The Inbox is the page now. */
    selected: boolean;
    lang: "pt" | "en";
    now: number;
    onmenu: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
    onopen: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const channel = $derived(chatChannelRow(me));
  const fresh = $derived(
    !!channel &&
      (roomNeedsYou(countsOf(me), channel.id) > 0 ||
        unreadCount(channel, seen[channel.id] ?? 0) !== null),
  );
  const line = $derived(
    channel?.last_text?.trim() || t("Seu Inbox · avisos, novidades e resumo"),
  );
</script>

<div data-chat-pinned class="shrink-0 pb-1">
  <InboxItem
    {selected}
    title={CHANNEL_NAME}
    pinned={t("Fixada")}
    dot={fresh ? t("Novidade") : null}
    time={channel?.updated_at
      ? shortAgo(channel.updated_at, now, lang === "en")
      : null}
    strong={fresh}
    preview={{ text: line, who: null }}
    {t}
    labels={{ you: homeText(lang, "you") }}
    menu={channel
      ? (trigger, point) => onmenu(channel.id, trigger, point)
      : undefined}
    onopen={() => onopen()}
  >
    {#snippet avatar()}<RoomAvatar
        size="sm"
        title={CHANNEL_NAME}
        icon={null}
        person={{ email: "ai" }}
        {lang}
        surface="sidebar"
        unread={null}
        busy={false}
        call={null}
      />{/snippet}
  </InboxItem>
</div>
