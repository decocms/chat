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
  import { roomRows, type RoomRow } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  import {
    callText,
    conversationEntries,
    lastLine,
    roomIcon,
    rowTitle,
    targetHref,
    asksYou,
    waitsByRoom,
    type ChatListKind,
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
   */
  let {
    me,
    facts,
    now,
    lang,
    ago,
    onnavigate,
    onmenu,
    mentioned,
    kind = "all",
    shown,
    only,
    label,
    hidden = false,
    empty,
  }: {
    me: MeResult;
    /** The state module's facts: the rows, their order, bold and red number (`roomRows`). */
    facts: Facts;
    now: number;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
    /** Opens a room's or DM's menu (a long press, a right-click, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
    /** Rooms with an @ of you not yet seen (the Inbox's mentions); asks waiting on you count without it. */
    mentioned?: ReadonlySet<string>;
    /** The foot bar's Salas (rooms) or DMs (DMs and groups); "all" with no foot bar. */
    kind?: ChatListKind;
    /** The home has already selected the rooms for its active filter, in list order. */
    shown?: readonly RoomRow[];
    /** Only these rooms and DMs, in the list's own order: the phone home's search in place (HomeSearchResults). */
    only?: readonly string[];
    /** The list's name for a screen reader, when it is not the home's list ("Conversas"). */
    label?: string;
    /** Out of sight but kept, with its rows and scroll: the home while its search shows results. */
    hidden?: boolean;
    empty?: string;
  } = $props();
  const mentionsYou = (roomId: string) =>
    !!mentioned?.has(roomId) ||
    (byRoom.get(roomId) ?? []).some((wait) => asksYou(wait));
  const rows = $derived(
    shown ?? roomRows(facts, only ? { rooms: only } : kind),
  );
  // A DM's row shows its person, a group's two of its people's faces (a group's Avatar), not the room's.
  const conversations = $derived(conversationEntries(me));
  const byRoom = $derived(waitsByRoom(me.waits));
  const t = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  const href = (id: string) => targetHref({ roomId: id });
  // A chat with a new message goes to the top, and the rows slide there (flipList.ts).
  let list = $state<HTMLElement | null>(null);
  const order = $derived(rows.map((row) => row.room.id).join());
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
  {hidden}
  data-home-chats={only ? undefined : kind}
  aria-label={label ?? homeText(lang, "chats")}
  class="w-full px-2"
>
  <ul bind:this={list} class="m-0 list-none p-0">
    {#each rows as row (row.room.id)}{@const room = row.room}{@const here = {
        count: row.red,
        waits: byRoom.get(room.id) ?? [],
      }}{@const entry = conversations.get(room.id)}{@const dm =
        entry && "dm" in entry ? entry.dm : undefined}{@const group =
        entry && "group" in entry ? entry.group : undefined}{@const title =
        rowTitle(room, entry, lang)}
      <li
        use:roomMenuTrigger={onmenu
          ? (trigger, point) => onmenu(room.id, trigger, point)
          : undefined}
      >
        <InboxRow
          data-home-chat={room.id}
          href={href(room.id)}
          {title}
          time={row.at ? ago(row.at) : null}
          strong={row.unread}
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
            unread: row.newCount,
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
                size="base"
                surface="background"
              />{:else}<RoomAvatar
                size="base"
                {title}
                icon={roomIcon(room)}
                person={dm}
                {lang}
                surface="background"
                busy={(room.busy_until ?? 0) > now}
                call={callText(room, lang) || null}
              />{/if}{/snippet}
        </InboxRow>
      </li>{:else}{#if empty}<li
          class="px-3 py-6 text-center text-sm text-muted-foreground"
        >
          {empty}
        </li>{/if}{/each}
  </ul>
</nav>
