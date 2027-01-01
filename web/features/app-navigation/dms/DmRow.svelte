<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import type { Facts } from "../../../../shared/state/types";
  import type { HomeLanguage } from "../../home/copy";
  import type { ConversationEntry } from "../../home/model";
  import ConversationRow from "../ConversationRow.svelte";
  import type { AppNavigationSession } from "../controller";
  import { roomMenuTrigger, type MenuPoint } from "../roomMenuTrigger";
  import { conversationRoom, isOnline } from "./conversation";
  /** A DM or a group conversation in your DM list, with its menu. A group (src/rooms.ts openGroup) is an ordinary room,
   *  listed here with the DMs, and has no presence: presence is a DM's (src/presence.ts). */
  const props: {
    controller: AppNavigationSession;
    conversation: ConversationEntry;
    me: MeResult | null;
    facts: Facts;
    online: Record<string, boolean>;
    now: number;
    /** The open room. */
    current: string | null;
    lang: HomeLanguage;
  } = $props();
  const id = $derived(conversationRoom(props.conversation).id);
  const isGroup = $derived("group" in props.conversation);
  const presence = () =>
    isOnline(props.conversation, props.online) ? "online" : "offline";
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    props.controller.openMenu(id, trigger, point);
  const open = () => props.controller.callbacks.navigate({ roomId: id });
</script>

<li
  data-dm={id}
  data-presence={isGroup ? undefined : presence()}
  data-group={isGroup ? id : undefined}
  class="-mx-2 max-md:-mx-4"
  use:roomMenuTrigger={openMenu}
>
  <ConversationRow
    conversation={props.conversation}
    me={props.me}
    facts={props.facts}
    online={props.online}
    now={props.now}
    selected={props.current === id}
    lang={props.lang}
    onopen={open}
  />
</li>
