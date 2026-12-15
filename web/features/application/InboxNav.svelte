<script lang="ts">
  // Conversas, the smart Inbox's sidebar tab on a computer (SmartSidebar, approved mock v5; Gimenes's Inbox v3 before
  // it): the same threads as a room sidebar's "Pra você" (src/forYou.ts: someone talked to you, your agent talked, or
  // you did), across your rooms, one list (Gimenes #12773; no rooms among them), in the DM list's row (ThreadInbox, InboxRow). Ten at a
  // time, the next ones as you scroll (inbox.ts). A row opens its thread beside the list (`/b/:id?t=…&inbox=1`,
  // HomeDesk). No header of its own (SmartSidebar's). A right-click,
  // a long press or Shift+F10 on a row opens the room's thread menu (ThreadMenu, as in a room's sidebar; Gimenes
  // #12622): copy its link, mark it done (POST /api/books/:id/threads/:epic/done, then the row leaves the list).
  // Under the list, its keys (HomeDesk handles them), always in view: the list is worked from the keyboard too.
  import { onMount, untrack } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { homeText } from "../home/copy";
  import { personVersion, roomIcon } from "../home/model";
  import {
    altShortcut as ALT_KEY,
    KBD_CLASS as KBD,
  } from "../app-navigation/shortcut";
  import ThreadInbox from "./ThreadInbox.svelte";
  import ConversationRow, {
    conversationRow,
  } from "../app-navigation/ConversationRow.svelte";
  import {
    dmEntries,
    groupEntries,
    type DmEntry,
    type GroupEntry,
  } from "../home/model";
  import ThreadMenu from "../room-sidebar/ThreadMenu.svelte";
  import { copyThreadLink } from "../room-sidebar/threadActions";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import type { BrowserApplicationServices } from "./browser";
  import type { ComposerDrafts } from "../composer/drafts";
  import type { ApplicationInbox } from "./inbox";
  import {
    inboxTarget,
    threadInboxRows,
    type ThreadInboxRow,
  } from "./threadInbox";
  let {
    owner,
    services,
    drafts,
    view = "all",
    unreadFirst = false,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** All: the threads you follow and your DMs, by time; Unread: only what is unread of both (Gimenes #12814). */
    view?: "all" | "unread";
    /** Unread first, then by time (Gimenes #12837). */
    unreadFirst?: boolean;
    /** The rooms' composer drafts: a row with an unsent draft shows it, as the room's list does (Gimenes #12809). */
    drafts?: ComposerDrafts;
  } = $props();
  const inbox = untrack(() => owner.state),
    done = untrack(() => owner.done),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const followed = $derived(
    threadInboxRows($inbox.threads, $personal.me, $personal.activity).filter(
      (row) => !$done.has(row.key),
    ),
  );
  // The conversation open beside the list (a DM is drawn in the home's frame): its row stays in Unread while you read.
  const openRoom = $derived(
    $application.route.kind === "room" && !$application.route.target.inbox
      ? $application.route.target.roomId
      : null,
  );
  const rows = $derived(
    view === "unread"
      ? followed.filter((row) => row.strong || row.key === selected)
      : followed,
  );
  // Your DMs and group conversations (the DM list's, home/model.ts), each with its row (ConversationRow).
  const conversationItems = $derived.by(() => {
    const me = $personal.me ?? null;
    const dms = dmEntries(me);
    const all: ({ dm: DmEntry } | { group: GroupEntry })[] = [
      ...(dms?.talked ?? []).map((dm) => ({ dm })),
      ...groupEntries(me).map((group) => ({ group })),
    ];
    return all
      .map((conversation) => {
        const room =
          "dm" in conversation ? conversation.dm.room : conversation.group.room;
        const open = openRoom === room.id;
        return {
          key: `dm:${room.id}`,
          ts: room.updated_at ?? 0,
          conversation,
          open,
          strong: conversationRow(
            me,
            $personal.seen,
            conversation,
            open,
            room.title ?? "",
          ).strong,
        };
      })
      .filter((item) => view !== "unread" || item.strong || item.open);
  });
  const conversationByKey = $derived(
    new Map(conversationItems.map((item) => [item.key, item])),
  );
  const loading = $derived(
    !rows.length && ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );
  // Relative time, as the DM list's: "agora", "5 min", "2h", "3d", then the date.
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
  const ago = (ts: number) => {
    const minutes = Math.floor((now - ts) / 60_000);
    if (minutes < 1) return t("agora");
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
    if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / 60 / 24)}d`;
    return new Intl.DateTimeFormat(services.locale, {
      day: "numeric",
      month: "short",
    }).format(ts);
  };
  const nameOf = (email: string) => email.split("@")[0] ?? email;
  const icons = $derived(
    new Map(
      ($personal.me?.books ?? []).map((room) => [room.id, roomIcon(room)]),
    ),
  );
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
  // A thread row's menu (ThreadMenu): one for the whole list, at the pointer (or under the row from the keyboard).
  let menu = $state<{
    row: ThreadInboxRow;
    trigger: HTMLElement;
    point: MenuPoint;
    keyboard: boolean;
  } | null>(null);
  let announcement = $state("");
  const say = (text: string) => (announcement = text);
  function closeMenu() {
    // From the keyboard the focus goes back to the row; after a pointer it does not (as in a room's sidebar).
    const trigger = menu?.keyboard ? menu.trigger : null;
    menu = null;
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    });
  }
  /** "Marcar como feita": done in its room, then out of the list; the thread open beside the list closes with it. */
  async function markDone(row: ThreadInboxRow) {
    const binding = owns();
    if (!binding) return;
    try {
      await services.personal.api.threadDone(row.item.book_id, row.item.thread);
    } catch {
      say(t("Não deu pra marcar como feita. Tente de novo."));
      return;
    }
    if (!owner.owns(binding)) return;
    if (selected === row.key) services.actions.navigate("/?inbox", true);
    owner.markDone(binding, row.key);
    say(t("Thread marcada como feita"));
  }
</script>

<nav
  aria-label={homeText(lang, "inbox")}
  data-inbox-nav
  class="flex min-h-0 flex-1 flex-col gap-3 font-sans text-sm leading-5"
>
  <!-- One list per binding: a new account's Inbox draws new rows, and an old row's click does nothing. -->
  {#key $inbox.binding}<div
      data-inbox-scroll
      class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {#if $inbox.error}<ErrorState
          title={t("Não foi possível carregar a caixa de entrada.")}
          compact
          onretry={() => {
            const binding = owns();
            if (binding) void owner.refresh(binding);
          }}
          retryLabel={t("Tentar de novo")}
        />{:else}<ThreadInbox
          {rows}
          conversations={conversationItems}
          {unreadFirst}
          me={$personal.me?.email ?? ""}
          {loading}
          {selected}
          {t}
          {ago}
          {lang}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          roomIcon={(id) => icons.get(id) || null}
          onopen={(row) => {
            if (owns())
              services.actions.navigate({ ...inboxTarget(row), inbox: true });
          }}
          more={!!$inbox.next}
          onmore={() => {
            const binding = owns();
            if (binding) void owner.loadMore(binding);
          }}
          empty={t("Nada pra você agora.")}
          drafts={unsent}
          menuKey={menu?.row.key ?? null}
          onmenu={(row) => (trigger, point) => {
            if (!owns()) return;
            const box = trigger.getBoundingClientRect();
            menu = {
              row,
              trigger,
              point: point ?? { x: box.left + 12, y: box.bottom },
              keyboard: !point,
            };
          }}
          >{#snippet conversation(key)}{@const item =
              conversationByKey.get(key)}{#if item}<div
                data-inbox-conversation={key.slice(3)}
              >
                <ConversationRow
                  conversation={item.conversation}
                  me={$personal.me}
                  seen={$personal.seen}
                  online={$personal.online}
                  now={$personal.now}
                  selected={item.open}
                  {lang}
                  onopen={() => {
                    if (owns())
                      services.actions.navigate({ roomId: key.slice(3) });
                  }}
                />
              </div>{/if}{/snippet}</ThreadInbox
        >{/if}
    </div>{/key}
  <p
    data-inbox-keys
    class="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-1 text-xs text-muted-foreground max-md:hidden"
  >
    <span class="flex items-center gap-1"
      ><kbd class={KBD}>J</kbd><kbd class={KBD}>K</kbd>{t(
        "anda na lista",
      )}</span
    ><span class="flex items-center gap-1"
      ><kbd class={KBD}>↵</kbd>{t("abre")}</span
    ><span class="flex items-center gap-1"
      ><kbd class={KBD}>{ALT_KEY}↓</kbd><kbd class={KBD}>{ALT_KEY}↑</kbd>{t(
        "próxima/anterior",
      )}</span
    >
  </p>
  {#key menu}{#if menu}{@const row = menu.row}<ThreadMenu
        epic={{ id: row.item.thread, title: row.item.title, done: row.done }}
        point={menu.point}
        {t}
        onclose={closeMenu}
        oncopy={() =>
          void copyThreadLink(row.item.book_id, row.item.thread, say, t)}
        onstatus={() => void markDone(row)}
      />{/if}{/key}
  <p role="status" aria-live="polite" class="sr-only">{announcement}</p>
</nav>
