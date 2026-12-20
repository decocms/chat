<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import type { Facts } from "../../../shared/state/types";
  import { CHANNEL_NAME } from "../../../shared/dm";
  import ConversationRow from "../app-navigation/ConversationRow.svelte";
  import { inboxChatRow, standIn, type DmEntry } from "../home/model";
  import { createApplicationCopy } from "../application/copy";
  /**
   * "chat" pinned on top of the sidebar's two tabs, Pra você and DMs (mock chat-inbox-v3, item 4): the Inbox is this
   * one conversation (the smart Inbox's room, where chat's notices are written: src/chatChannel.ts). Its line and its
   * unread number come from the Inbox's row of /api/me, once it has a line; before that, what the Inbox holds. A click opens the Inbox, as the rail's cube does. It is the DM list's row (ConversationRow, the
   * same width, padding, picture, unread number and selected state as the rows under it; Gimenes, deco.chat 38fcd452
   * msg 3126): only its name, pin, line and click are chat's.
   */
  let {
    me,
    facts,
    seen,
    selected,
    lang,
    now,
    onopen,
  }: {
    me: MeResult | null | undefined;
    facts: Facts;
    seen: Record<string, number>;
    /** The Inbox is the page now. */
    selected: boolean;
    lang: "pt" | "en";
    now: number;
    onopen: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  // Before the Inbox has a line it has no row in /api/me: a stand-in with no number and the Inbox's line.
  const entry = $derived<DmEntry>({
    email: "ai",
    name: CHANNEL_NAME,
    room: inboxChatRow(me) ?? standIn("", []),
    self: false,
  });
</script>

<!-- The DM list's rows reach the sidebar's edges (DmNav's li, InboxNav's scroll): this one too. -->
<div data-chat-pinned class="-mx-2 shrink-0 max-md:-mx-4">
  <ConversationRow
    conversation={{ dm: entry }}
    {me}
    {facts}
    {seen}
    online={{}}
    {now}
    {selected}
    {lang}
    title={CHANNEL_NAME}
    href={null}
    pinned={t("Fixada")}
    fallback={t("Seu Inbox · avisos, novidades e resumo")}
    {onopen}
  />
</div>
