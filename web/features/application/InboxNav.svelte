<script lang="ts">
  // Conversas, the smart Inbox's sidebar tab on a computer (SmartSidebar, approved mock v5; Gimenes's Inbox v3 before
  // it): the same threads as a room sidebar's "Pra você" (src/forYou.ts: someone talked to you, your agent talked, or
  // you did), across your rooms, one list (Gimenes #12773; no rooms among them), in the DM list's row (ThreadInbox, InboxRow). Ten at a
  // time, the next ones as you scroll (inbox.ts). A row opens its thread beside the list (`/b/:id?t=…&inbox=1`,
  // HomeDesk). No header of its own (SmartSidebar's). A right-click,
  // a long press or Shift+F10 on a row opens the room's thread menu (ThreadMenu, as in a room's sidebar; Gimenes
  // #12622): copy its link, mark it done (POST /api/books/:id/threads/:epic/done, then the row leaves the list).
  import { onMount, untrack, type Snippet } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { homeText } from "../home/copy";
  import { personVersion, roomIconById } from "../home/model";
  import ThreadInbox from "./ThreadInbox.svelte";
  import InboxZeroReward from "../reward/InboxZeroReward.svelte";
  import { roomRows } from "../../../shared/state/select";
  import ConversationRow from "../app-navigation/ConversationRow.svelte";
  import { conversationEntries } from "../home/model";
  import type { BrowserApplicationServices } from "./browser";
  import type { ComposerDrafts } from "../composer/drafts";
  import { inboxFoot, type ApplicationInbox, type InboxBinding } from "./inbox";
  import {
    inboxTarget,
    inboxThreadRows,
    threadKey,
    type ThreadInboxRow,
  } from "./threadInbox";
  import { rowAgo } from "../room-sidebar/inbox";
  import { conversationFacts, type ListFilter } from "../list-pills/model";
  let {
    owner,
    services,
    drafts,
    filter = "all",
  }: {
    /** The pill's filter (SmartSidebar: Não lidas, Esperando você, Abertas); Pra você: every row. */
    filter?: ListFilter;
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** The rooms' composer drafts: a row with an unsent draft shows it, as the room's list does (Gimenes #12809). */
    drafts?: ComposerDrafts;
  } = $props();
  const inbox = untrack(() => owner.state),
    personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const followed = $derived(
    inboxThreadRows(
      $facts,
      "threads",
      new Set($inbox.threads.map((thread) => threadKey(thread))),
      $personal.me?.notification_level,
    ),
  );
  // The conversation open beside the list (a DM is drawn in the home's frame): no number on its row while you read.
  const openRoom = $derived(
    $application.route.kind === "room" && !$application.route.target.inbox
      ? $application.route.target.roomId
      : null,
  );
  // Todas: the threads you follow, DMs and groups in one list.
  const rows = $derived(followed);
  // Your DMs and group conversations, the DM list's rows (the state module's `roomRows`: "Você" too, like any other,
  // once something was written there), each drawn by ConversationRow.
  const conversationItems = $derived.by(() => {
    const entries = conversationEntries($personal.me ?? null);
    return roomRows($facts, "dms", openRoom).flatMap((row) => {
      const conversation = entries.get(row.room.id);
      return conversation
        ? [
            {
              key: `dm:${row.room.id}`,
              at: row.at,
              conversation,
              open: openRoom === row.room.id,
              unread: row.unread,
              red: row.red,
              facts: conversationFacts(row),
            },
          ]
        : [];
    });
  });
  const conversationByKey = $derived(
    new Map(conversationItems.map((item) => [item.key, item])),
  );
  // No row before the binding's first page: /api/me's waits and DMs alone would draw rows that the page then moves.
  const loading = $derived(!$inbox.loaded && !$inbox.error);
  // Relative time, as every list of threads: "agora", "5 min", "3 h", "2 d" (rowAgo).
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
  const ago = (ts: number) => rowAgo(ts, now, t("agora"));
  const nameOf = (email: string) => email.split("@")[0] ?? email;
  const icons = $derived(roomIconById($personal.me));
  // The row open beside the list: the route's (`?inbox=1`).
  const selected = $derived.by(() => {
    const route = $application.route;
    return route.kind === "room" && route.target.inbox === true
      ? `${route.target.roomId}/${route.target.thread || "main"}`
      : null;
  });
  // The rows' unsent drafts on this device (composer/drafts.ts `unsent`, the room sidebar's source), by row key; read
  // again only when a draft starts or ends. The thread open beside the list has its composer in view: no mark.
  const unsentChanges = untrack(() => drafts?.unsentChanges);
  const unsent = $derived.by(() => {
    void $unsentChanges;
    const me = $personal.me?.email;
    const out = new Map<string, string>();
    if (!drafts || !me) return out;
    const byRoom = new Map<string, Map<string, string>>();
    for (const row of rows) {
      if (row.key === selected) continue;
      const room = row.item.book_id;
      let found = byRoom.get(room);
      if (!found) byRoom.set(room, (found = drafts.unsent(me, room)));
      const text = found.get(row.item.thread);
      if (text) out.set(row.key, text);
    }
    return out;
  });
  const owns = () => {
    const binding = $inbox.binding;
    return binding && owner.owns(binding) ? binding : null;
  };
  /** "Marcar como feita": done in its room, then out of the list; the thread open beside the list closes with it. */
  async function markDone(
    binding: InboxBinding,
    row: ThreadInboxRow,
    say: (text: string) => void,
  ) {
    if (!owner.owns(binding)) return;
    try {
      await services.personal.api.threadDone(row.item.book_id, row.item.thread);
    } catch {
      if (owner.owns(binding)) say(t("Não deu para marcar como feita."));
      return;
    }
    if (!owner.owns(binding)) return;
    if (selected === row.key) services.actions.navigate("/?inbox", true);
    owner.markDone(binding, row.key);
    say(t("Thread marcada como feita"));
  }
</script>

{#snippet reward(fallback: Snippet)}<InboxZeroReward
    size="compact"
    me={$personal.me?.email ?? ""}
    open={0}
    {t}
    avatarVersion={(email) => personVersion($personal.me ?? null, email)}
    class="absolute inset-0"
    children={fallback}
  />{/snippet}

<nav
  aria-label={homeText(lang, "inbox")}
  data-inbox-nav
  class="flex min-h-0 flex-1 flex-col gap-3 font-sans text-sm leading-5"
>
  <!-- One list per binding: a new account's Inbox draws new rows, and an old row's click does nothing. -->
  {#key $inbox.binding}<div
      data-inbox-scroll
      class="relative -mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {#if $inbox.error}<ErrorState
          title={t("Não deu para carregar a caixa de entrada.")}
          compact
          onretry={() => {
            const binding = owns();
            if (binding) owner.retry(binding);
          }}
          retryLabel={t("Tentar de novo")}
        />{/if}
      {#if !$inbox.error || rows.length}<ThreadInbox
          {rows}
          conversations={conversationItems}
          me={$personal.me?.email ?? ""}
          {loading}
          holding={$inbox.phase === "loading"}
          {selected}
          {t}
          {ago}
          {lang}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          roomIcon={icons}
          onopen={(row) => {
            if (owns())
              services.actions.navigate({ ...inboxTarget(row), inbox: true });
          }}
          {...inboxFoot(owner, $inbox)}
          failed={!$inbox.error && !!$inbox.moreFailed}
          empty={filter === "unread"
            ? t("Nada novo agora.")
            : filter === "waiting"
              ? t("Nada esperando você agora.")
              : filter === "open"
                ? t("Nenhuma thread aberta.")
                : t("Nada pra você agora.")}
          {filter}
          keys
          drafts={unsent}
          menuOwner={owner}
          onstatus={markDone}
          zero={filter === "all" ? reward : undefined}
          >{#snippet conversation(key, shortcut)}{@const item =
              conversationByKey.get(key)}{#if item}<div
                data-inbox-conversation={key.slice(3)}
              >
                <ConversationRow
                  conversation={item.conversation}
                  me={$personal.me}
                  facts={$facts}
                  online={$personal.online}
                  now={$personal.now}
                  selected={item.open}
                  {shortcut}
                  {lang}
                  onopen={() => {
                    if (owns())
                      services.actions.navigate({ roomId: key.slice(3) });
                  }}
                />
              </div>{/if}{/snippet}</ThreadInbox
        >{/if}
    </div>{/key}
</nav>
