<script lang="ts" module>
  import type { ApplicationRoute } from "../app-navigation/router";

  const NO_DRAFTS: ReadonlyMap<string, string> = new Map();
  const nameOf = (email: string) => email.split("@")[0] ?? email;
  /** The conversation open beside the list (a DM is drawn in the home's frame): no number on its row while you read. */
  const openRoom = (route: ApplicationRoute) =>
    route.kind === "room" && !route.target.inbox ? route.target.roomId : null;
</script>

<script lang="ts">
  // Conversas, the smart Inbox's sidebar tab on a computer (SmartSidebar, approved mock v5; Gimenes's Inbox v3 before
  // it): the same threads as a room sidebar's "Pra você" (src/forYou.ts: someone talked to you, your agent talked, or
  // you did), across your rooms, one list (Gimenes #12773; no rooms among them), in the DM list's row (ThreadInbox, InboxRow). Ten at a
  // time, the next ones as you scroll (inbox.ts). A row opens its thread beside the list (`/b/:id?t=…&inbox=1`,
  // HomeDesk). No header of its own (SmartSidebar's). A right-click,
  // a long press or Shift+F10 on a row opens the room's thread menu (ThreadMenu, as in a room's sidebar; Gimenes
  // #12622): copy its link, mark it done (POST /api/books/:id/threads/:epic/done, then the row leaves the list).
  import { untrack } from "svelte";
  import { MinuteClock } from "../../lib/client/minuteClock.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import type { ComposerDrafts } from "../composer/drafts";
  import { homeText } from "../home/copy";
  import { personVersion, roomIconById } from "../home/model";
  import type { ListFilter } from "../list-pills/model";
  import { rowAgo } from "../room-sidebar/inbox";
  import type { RowShortcut } from "../room-sidebar/threadRow";
  import type { BrowserApplicationServices } from "./browser";
  import { inboxFoot, type ApplicationInbox } from "./inbox";
  import { openThread } from "./deskThread";
  import InboxConversation from "./InboxConversation.svelte";
  import { navActions } from "./navActions";
  import { conversationItems, unsentDrafts } from "./navRows";
  import ThreadInbox from "./ThreadInbox.svelte";
  import { EMPTY_INBOX, inboxRows } from "./threadInbox";
  const props: {
    /** The pill's filter (SmartSidebar: Não lidas, Esperando você, Abertas); Pra você: every row. */
    filter?: ListFilter;
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** The rooms' composer drafts: a row with an unsent draft shows it, as the room's list does (Gimenes #12809). */
    drafts?: ComposerDrafts;
  } = $props();
  const { owner, services, inbox, personal, facts, application, t, changes } =
    untrack(() => ({
      owner: props.owner,
      services: props.services,
      inbox: props.owner.state,
      personal: props.services.personal.state,
      facts: props.services.personal.facts,
      application: props.services.state,
      t: props.services.t,
      changes: props.drafts?.unsentChanges,
    }));
  const view = () => $inbox;
  const route = () => application.current.route;
  const me = () => personal.current.me ?? null;
  const lang = () => (services.language === "en" ? "en" : "pt");
  /** The row open beside the list. */
  const openKey = () => openThread(route())?.key ?? null;
  const filter = () => props.filter ?? "all";
  // Todas: the threads you follow, DMs and groups in one list.
  const rows = $derived(inboxRows(facts.current, view().threads, me()));
  const conversations = $derived(
    conversationItems(facts.current, me(), openRoom(route())),
  );
  // Read again only when a draft starts or ends.
  const unsent = $derived.by(() => {
    void $changes;
    const email = me()?.email;
    return props.drafts && email
      ? unsentDrafts(props.drafts, email, rows, openKey())
      : NO_DRAFTS;
  });
  // Relative time, as every list of threads: "agora", "5 min", "3 h", "2 d" (rowAgo).
  const clock = new MinuteClock();
  const ago = (ts: number) => rowAgo(ts, clock.now, t("agora"));
  const versionOf = (email: string) => personVersion(me(), email);
  const conversationOf = (key: string) =>
    conversations.find((item) => item.key === key);
  const actions = navActions(owner, services, t, () => ({
    binding: view().binding,
    open: openKey(),
  }));
</script>

{#snippet conversation(key: string, shortcut: RowShortcut | null)}{@const item =
    conversationOf(key)}{#if item}<InboxConversation
      {item}
      {services}
      {shortcut}
      onopen={actions.openConversation}
    />{/if}{/snippet}

<nav
  aria-label={homeText(lang(), "inbox")}
  data-inbox-nav
  class="flex min-h-0 flex-1 flex-col gap-3 font-sans text-sm leading-5"
>
  <!-- One list per binding: a new account's Inbox draws new rows, and an old row's click does nothing. -->
  {#key view().binding}<div
      data-inbox-scroll
      class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {#if view().error}<ErrorState
          title={t("Não deu para carregar a caixa de entrada.")}
          compact
          onretry={actions.retry}
          retryLabel={t("Tentar de novo")}
        />{/if}
      <!-- No row before the binding's first page: /api/me's waits and DMs alone would draw rows that the page then
           moves. -->
      {#if !view().error || rows.length}<ThreadInbox
          {rows}
          {conversations}
          me={me()?.email ?? ""}
          loading={!view().loaded && !view().error}
          holding={view().phase === "loading"}
          selected={openKey()}
          {t}
          {ago}
          lang={lang()}
          name={nameOf}
          avatarVersion={versionOf}
          roomIcon={roomIconById(me())}
          onopen={actions.open}
          {...inboxFoot(owner, view())}
          failed={!view().error && !!view().moreFailed}
          empty={t(EMPTY_INBOX[filter()])}
          filter={filter()}
          keys
          drafts={unsent}
          menuOwner={owner}
          onstatus={actions.markDone}
          {conversation}
        />{/if}
    </div>{/key}
</nav>
