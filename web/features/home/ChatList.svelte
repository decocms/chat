<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { MeResult, OrgRoom } from "../../../shared/schemas";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import { createFlipList } from "../../lib/components/flipList";
  import { untrack } from "svelte";
  import { createApplicationCopy } from "../application/copy";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  import { homeText, type HomeLanguage } from "./copy";
  import { needsYouHere } from "../waits/model";
  import {
    chatList,
    callText,
    groupEntries,
    lastLine,
    roomIcon,
    targetHref,
    asksYou,
    unreadCount,
    waitsByRoom,
    type RoomTarget,
  } from "./model";
  /**
   * The phone's home, like a chat app's: one list, no sections (Gimenes, after Inbox v3: no "Waiting for you"
   * above "Chats"; what waits on you is its room's badge, and the "Pra você" chip lists it). Every room and DM,
   * the newest message first, each with its
   * avatar (✻, waits), its name, who wrote last and what, and when with the
   * unread count and an @ when it mentions you (its StateBadge). A room where an
   * agent works says so in place of its last line. Invites and message
   * requests ("Pedidos") are not here: they are rows of the phone's user
   * center, over this list (HomePanel).
   * Every row is the Inbox's ("Pra você" chip, ThreadInbox): the same InboxRow, avatar size, type and badge
   * (Gimenes: "all should copy for you and use the same sizes"). The avatar is the room's (or the DM's person, or
   * a group's two faces), at the Inbox avatar's 40px.
   * A computer's home sidebar draws it as its Salas tab (`rooms` + `sidebar`, Pamela's "uma navegação", for Gui: no
   * screen showed all my rooms together): rooms and groups only, no DM (the DMs tab has them), at the DM list's 32px
   * avatar and row, scrolling itself.
   */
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
    sidebar = false,
    current = null,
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
    /** Rooms and groups only: no DM. */
    rooms?: boolean;
    /** In a computer's sidebar: the DM list's row (32px avatar, the sidebar's color), and the list scrolls itself. */
    sidebar?: boolean;
    /** The room open now (its row is selected). */
    current?: string | null;
  } = $props();
  const mentionsYou = (roomId: string) =>
    !!mentioned?.has(roomId) ||
    (byRoom.get(roomId) ?? []).some((wait) => asksYou(wait));
  const rows = $derived(chatList(me).filter(({ room }) => !rooms || !room.dm));
  const surface = $derived<"sidebar" | "background">(
    sidebar ? "sidebar" : "background",
  );
  // A group conversation's row shows two of its people's faces (a group's Avatar), not the room's.
  const groups = $derived(
    new Map(groupEntries(me).map((entry) => [entry.room.id, entry])),
  );
  const byRoom = $derived(waitsByRoom(me.waits));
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
  // A chat with a new message goes to the top, and the rows slide there (flipList.ts).
  let list = $state<HTMLElement | null>(null);
  const order = $derived(rows.map(({ room }) => room.id).join());
  const flip = createFlipList(() =>
    list ? list.querySelectorAll<HTMLElement>(":scope > li") : [],
  );
  $effect.pre(() => {
    void order;
    untrack(flip.measure);
  });
  $effect(() => {
    void order;
    untrack(flip.play);
  });
</script>

<nav
  data-home-chats={rooms ? "rooms" : "all"}
  aria-label={rooms ? t("Salas") : homeText(lang, "chats")}
  class={sidebar
    ? "flex min-h-0 flex-1 flex-col font-sans text-sm leading-5"
    : "w-full px-2"}
>
  <ul
    bind:this={list}
    class={sidebar
      ? "m-0 -mx-2 flex min-h-0 flex-1 list-none flex-col overflow-y-auto overscroll-contain px-2"
      : "m-0 list-none p-0"}
  >
    {#each rows as { room, dm } (room.id)}{@const here = needsYouHere(
        me,
        room.id,
      )}{@const news = unreadCount(room, seen[room.id] ?? 0)}{@const group =
        groups.get(room.id)}
      <li
        data-sala={sidebar ? room.id : undefined}
        class={sidebar ? "-mx-2" : undefined}
        use:roomMenuTrigger={onmenu
          ? (trigger, point) => onmenu(room.id, trigger, point)
          : undefined}
      >
        <InboxRow
          data-home-chat={room.id}
          href={href(room.id)}
          selected={current === room.id}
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
          {#snippet avatar()}{#if group}<Avatar
                subject={{
                  kind: "group",
                  people: group.others,
                  label: homeText(lang, "groupWith", {
                    names: group.others.map((person) => person.name).join(", "),
                  }),
                }}
                size={sidebar ? "sm" : "base"}
                {surface}
              />{:else}<RoomAvatar
                size={sidebar ? "sm" : "base"}
                title={titleOf(room, dm)}
                icon={roomIcon(room)}
                person={dm}
                {lang}
                {surface}
                busy={(room.busy_until ?? 0) > now}
                call={callText(room, lang) || null}
              />{/if}{/snippet}
        </InboxRow>
      </li>{:else}{#if sidebar}<li
          data-home-chats-empty
          class="px-2 py-3 text-sm text-muted-foreground"
        >
          {t("Você ainda não está em nenhuma sala.")}
        </li>{/if}{/each}
  </ul>
</nav>
