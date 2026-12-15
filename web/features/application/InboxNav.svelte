<script lang="ts">
  // Conversas, the smart Inbox's sidebar tab on a computer (SmartSidebar, approved mock v5; Gimenes's Inbox v3 before
  // it): the same threads as a room sidebar's "Pra você" (src/forYou.ts: someone talked to you, your agent talked, or
  // you did), across your rooms, and your rooms among them, in the DM list's row (ThreadInbox, InboxRow). Ten at a
  // time, the next ones as you scroll (inbox.ts). A row opens its thread beside the list (`/b/:id?t=…&inbox=1`,
  // HomeDesk). No header of its own (SmartSidebar's). A right-click,
  // a long press or Shift+F10 on a row opens the room's thread menu (ThreadMenu, as in a room's sidebar; Gimenes
  // #12622): copy its link, mark it done (POST /api/books/:id/threads/:epic/done, then the row leaves the list).
  // Under the list, its keys (HomeDesk handles them), always in view: the list is worked from the keyboard too.
  import { onMount, untrack } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { homeText } from "../home/copy";
  import {
    isConversationRoom,
    lastLine,
    personVersion,
    roomIcon,
    unreadCount,
  } from "../home/model";
  import { isSmartInboxId } from "../../../shared/dm";
  import {
    altShortcut as ALT_KEY,
    KBD_CLASS as KBD,
  } from "../app-navigation/shortcut";
  import ThreadInbox from "./ThreadInbox.svelte";
  import ThreadMenu from "../room-sidebar/ThreadMenu.svelte";
  import { copyThreadLink } from "../room-sidebar/threadActions";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox } from "./inbox";
  import {
    conversaRooms,
    inboxTarget,
    threadInboxRows,
    type ThreadInboxRow,
  } from "./threadInbox";
  let {
    owner,
    services,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
  } = $props();
  const inbox = untrack(() => owner.state),
    done = untrack(() => owner.done),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const rows = $derived(
    threadInboxRows($inbox.threads, $personal.me, $personal.activity).filter(
      (row) => !$done.has(row.key),
    ),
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
  const roomRows = $derived.by(() => {
    const me = $personal.me;
    if (!me) return [];
    return conversaRooms(
      me,
      new Set(rows.map((row) => row.key)),
      me.books
        .filter((room) => !room.dm && !isSmartInboxId(room.id))
        .map((room) => ({
          id: room.id,
          title: room.title ?? "deco.chat",
          icon: roomIcon(room) ?? null,
          ts: room.updated_at ?? 0,
          line: lastLine(room, me, lang),
          unread: unreadCount(room, $personal.seen[room.id] ?? 0),
          conversation: isConversationRoom(me, room.id),
          busy: (room.busy_until ?? 0) > $personal.now,
        })),
    );
  });
  // The row open beside the list: the route's (`?inbox=1`).
  const selected = $derived.by(() => {
    const route = $application.route;
    return route.kind === "room" && route.target.inbox === true
      ? `${route.target.roomId}/${route.target.thread || "main"}`
      : null;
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
          rooms={roomRows}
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
          roomHref={(id) => `/b/${id}?inbox=1`}
          onroom={(room) => {
            // In place, beside the list, as a thread row (Gimenes #12763); the pane's "open room" leaves the list.
            if (owns())
              services.actions.navigate({ roomId: room.id, inbox: true });
          }}
        />{/if}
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
