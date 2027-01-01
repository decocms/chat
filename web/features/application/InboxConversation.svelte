<script lang="ts">
  import { untrack } from "svelte";
  import ConversationRow from "../app-navigation/ConversationRow.svelte";
  import type { RowShortcut } from "../room-sidebar/threadRow";
  import type { BrowserApplicationServices } from "./browser";
  import type { ConversationItem } from "./navRows";
  /** A DM or a group in the Inbox's list on a computer, as in the DM list. */
  let {
    item,
    services,
    shortcut,
    onopen,
  }: {
    item: ConversationItem;
    services: BrowserApplicationServices;
    shortcut: RowShortcut | null;
    onopen: (roomId: string) => void;
  } = $props();
  const { personal, facts } = untrack(() => ({
    personal: services.personal.state,
    facts: services.personal.facts,
  }));
  const open = () => onopen(item.roomId);
</script>

<div data-inbox-conversation={item.roomId}>
  <ConversationRow
    conversation={item.conversation}
    me={personal.current.me}
    facts={facts.current}
    online={personal.current.online}
    now={personal.current.now}
    selected={item.open}
    {shortcut}
    lang={services.language === "en" ? "en" : "pt"}
    onopen={open}
  />
</div>
