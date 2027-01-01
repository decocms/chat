<script lang="ts" module>
  import type { ThreadInboxRow } from "../../application/threadInbox";
  import { inboxTarget } from "../../application/threadInbox";

  const EMPTY = {
    all: "Nada pra você agora.",
    unread: "Nada novo agora.",
    waiting: "Nada esperando você agora.",
    open: "Nenhuma thread aberta.",
  } as const;
  const nameOf = (email: string) => email.split("@")[0] ?? email;
</script>

<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import type { Translate } from "../../../lib/translate";
  import { inboxFoot, type InboxSnapshot } from "../../application/inbox";
  import ThreadInbox from "../../application/ThreadInbox.svelte";
  import { inboxFilter } from "../../list-pills/model";
  import ChatPinned from "../../smart-inbox/ChatPinned.svelte";
  import { personVersion, roomIconById } from "../model";
  import type { HomeBridge } from "../types";
  import type { PhoneInbox } from "./inbox.svelte";
  /** The phone's Inbox (Escada, Gui 2026-12-27): "chat" pinned over the threads for you, as in the approved demo. */
  const props: {
    home: HomeBridge;
    me: MeResult;
    inbox: PhoneInbox;
    view: InboxSnapshot | undefined;
    t: Translate;
    /** Out of sight but kept: the search shows its results. */
    hidden: boolean;
  } = $props();
  const personal = $derived(props.home.personal);
  const versionOf = (email: string) => personVersion(props.me, email);
  const open = (row: ThreadInboxRow) => props.home.onnavigate(inboxTarget(row));
</script>

<nav
  hidden={props.hidden}
  data-home-inbox-list="foryou"
  aria-label={props.t("Pra você")}
  class="w-full px-2"
>
  <!-- ChatPinned pulls itself out to a sidebar's edges (-mx-4 on a phone): px-4 lines it up with the rows. -->
  {#if props.home.oninbox}<div class="px-4">
      <ChatPinned
        me={props.me}
        facts={personal.facts.current}
        selected={false}
        lang={props.home.lang}
        now={personal.state.current.now}
        onopen={props.home.oninbox}
      />
    </div>{/if}
  <ThreadInbox
    rows={props.inbox.rows}
    me={props.me.email}
    loading={!props.view?.loaded && !props.view?.error}
    holding={props.view?.phase === "loading"}
    t={props.t}
    ago={props.home.ago}
    name={nameOf}
    avatarVersion={versionOf}
    roomIcon={roomIconById(props.me)}
    lang={props.home.lang}
    onopen={open}
    {...inboxFoot(props.home.inbox, props.view)}
    empty={props.t(EMPTY[props.inbox.pill])}
    filter={inboxFilter(props.inbox.pill)}
    menuOwner={props.home.inbox}
  />
</nav>
