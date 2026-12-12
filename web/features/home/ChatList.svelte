<script lang="ts">
  import type { MeResult, OrgRoom } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import GroupAvatar from "../../lib/components/GroupAvatar.svelte";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import { createApplicationCopy } from "../application/copy";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  import { homeText, type HomeLanguage } from "./copy";
  import { byImportance } from "./deskHand";
  import { needsYouHere } from "../waits/model";
  import {
    chatList,
    claudeWait,
    callText,
    dmEntry,
    groupEntries,
    lastLine,
    homeWaitText,
    roomIcon,
    roomLabel,
    targetHref,
    asksYou,
    unreadCount,
    waitTarget,
    waitsByRoom,
    type RoomTarget,
    type Wait,
  } from "./model";
  /**
   * The phone's home, like a chat app's: what waits on you pinned on top (the
   * most pressing first, a few at most; "See all" opens the rest in place,
   * as WhatsApp does, Gimenes #3942), then every room and DM, the newest message first, each with its
   * avatar (✻, waits), its name, who wrote last and what, and when with the
   * unread count and an @ when it mentions you (its StateBadge). A room where an
   * agent works says so in place of its last line. Invites and message
   * requests ("Pedidos") are not here: they are rows of the phone's user
   * center, over this list (HomePanel).
   * Every row is the Inbox's ("Pra você" chip, ThreadInbox): the same InboxRow, avatar size, type and badge
   * (Gimenes: "all should copy for you and use the same sizes"). The avatar is the room's (or the DM's person, or
   * a group's two faces), at the Inbox avatar's 40px.
   */
  const PINNED = 3;
  let {
    me,
    seen,
    now,
    lang,
    ago,
    onnavigate,
    onmenu,
    mentioned,
    rooms = false,
  }: {
    me: MeResult;
    seen: Record<string, number>;
    now: number;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
    /** Opens a room's or DM's menu (a long press, a right-click, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
    /** Rooms with an @ of you not yet seen (the Inbox's mentions); asks waiting on you count without it. */
    mentioned?: ReadonlySet<string>;
    /** Rooms only (the phone's "Salas" chip, Pamela's v2): no DM, no group and no waits on top; those are in the one
     *  list of the Conversas chip. */
    rooms?: boolean;
  } = $props();
  const mentionsYou = (roomId: string) =>
    !!mentioned?.has(roomId) ||
    (byRoom.get(roomId) ?? []).some((wait) => asksYou(wait));
  const rows = $derived(
    chatList(me).filter(({ room }) => !rooms || (!room.dm && room.group !== 1)),
  );
  // A group conversation's row shows two of its people's faces (GroupAvatar), not the room's.
  const groups = $derived(
    new Map(groupEntries(me).map((entry) => [entry.room.id, entry])),
  );
  const byRoom = $derived(waitsByRoom(me.waits));
  const waits = $derived(byImportance(me.waits));
  let expanded = $state(false);
  const pinned = $derived(
    rooms ? [] : expanded ? waits : waits.slice(0, PINNED),
  );
  const who = (wait: Wait) =>
    claudeWait(wait)
      ? homeText(lang, "yourClaude")
      : wait.author === "ai"
        ? "@vibe"
        : (wait.author_name || wait.author.split("@")[0] || "").split(" ")[0];
  const t = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  const titleOf = (
    room: (typeof rows)[number]["room"],
    dm: (typeof rows)[number]["dm"],
  ) =>
    dm
      ? dm.self
        ? homeText(lang, "you")
        : dm.name
      : (room.title ?? "deco.chat");
  const href = (id: string) => targetHref({ roomId: id });
  const place = (wait: Wait) =>
    roomLabel(me, wait.book_id, wait.room, lang) +
    (wait.topic ? ` · ${wait.topic}` : "");
</script>

<nav data-home-chats aria-label={homeText(lang, "chats")} class="w-full px-2">
  {#if pinned.length}<section data-home-waiting class="mb-2">
      <SectionHeader
        level={4}
        title={homeText(lang, "waiting", { n: waits.length })}
      />
      <ul class="m-0 list-none p-0">
        {#each pinned as wait (wait.book_id + wait.ref)}{@const room =
            me.books.find((book) => book.id === wait.book_id)}{@const dm =
            dmEntry(me, wait.book_id)}
          <li>
            <InboxRow
              href={targetHref(waitTarget(wait))}
              title={place(wait)}
              time={ago(wait.ts)}
              strong
              preview={{
                text: `${who(wait)}: ${homeWaitText(wait, lang)}`,
                who: null,
              }}
              badge={{ waits: [wait] }}
              {t}
              labels={{ you: t("Você") }}
              onopen={() => onnavigate(waitTarget(wait))}
            >
              {#snippet avatar()}<RoomAvatar
                  size="base"
                  title={dm ? dm.name : wait.room}
                  icon={room ? roomIcon(room) : undefined}
                  person={dm}
                  {lang}
                  surface="background"
                />{/snippet}
            </InboxRow>
          </li>{/each}
      </ul>
      {#if waits.length > PINNED}<Button
          variant="ghost"
          size="sm"
          class="ml-1"
          data-home-waiting-more
          aria-expanded={expanded}
          onclick={() => (expanded = !expanded)}
          >{expanded
            ? homeText(lang, "showLess")
            : homeText(lang, "seeAllWaiting", { n: waits.length })}</Button
        >{/if}
    </section>
    <SectionHeader level={4} title={homeText(lang, "chats")} />{/if}
  <ul class="m-0 list-none p-0">
    {#each rows as { room, dm } (room.id)}{@const here = needsYouHere(
        me,
        room.id,
      )}{@const news = unreadCount(room, seen[room.id] ?? 0)}{@const group =
        groups.get(room.id)}
      <li
        use:roomMenuTrigger={onmenu
          ? (trigger, point) => onmenu(room.id, trigger, point)
          : undefined}
      >
        <InboxRow
          data-home-chat={room.id}
          href={href(room.id)}
          title={titleOf(room, dm)}
          time={room.updated_at ? ago(room.updated_at) : null}
          strong={here.count > 0 || !!news}
          preview={{
            text:
              callText(room, lang) ||
              ((room.busy_until ?? 0) > now
                ? homeText(lang, "agentWorking")
                : lastLine(room, me, lang, dm) || homeText(lang, "noMessages")),
            who: null,
          }}
          badge={{
            waits:
              here.waits.length || !mentionsYou(room.id)
                ? here.waits
                : [{ ref: "m", text: "", author: "" }],
            count: here.count,
            unread: news,
          }}
          {t}
          labels={{ you: t("Você") }}
          onopen={() => onnavigate({ roomId: room.id })}
        >
          {#snippet avatar()}{#if group}<GroupAvatar
                people={group.others}
                label={homeText(lang, "groupWith", {
                  names: group.others.map((person) => person.name).join(", "),
                })}
                size="base"
                surface="background"
              />{:else}<RoomAvatar
                size="base"
                title={titleOf(room, dm)}
                icon={roomIcon(room)}
                person={dm}
                {lang}
                surface="background"
                busy={(room.busy_until ?? 0) > now}
                call={callText(room, lang) || null}
              />{/if}{/snippet}
        </InboxRow>
      </li>{/each}
  </ul>
</nav>
