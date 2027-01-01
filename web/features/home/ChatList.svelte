<script lang="ts" module>
  import type { Wait } from "./model";

  const NO_WAITS: readonly Wait[] = [];
</script>

<script lang="ts">
  import { slideRows } from "../../lib/components/slideRows.svelte";
  import type { MeResult } from "../../../shared/schemas";
  import { roomRows } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import ChatRow from "./ChatRow.svelte";
  import { homeText, type HomeLanguage } from "./copy";
  import {
    conversationEntries,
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
   */
  const props: {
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
    /** Only these rooms and DMs, in the list's own order: the phone home's search in place (HomeSearchResults). */
    only?: readonly string[];
    /** The list's name for a screen reader, when it is not the home's list ("Conversas"). */
    label?: string;
    /** Out of sight but kept, with its rows and scroll: the home while its search shows results. */
    hidden?: boolean;
  } = $props();
  const kind = () => props.kind ?? "all";
  const scope = () => (props.only ? { rooms: props.only } : kind());
  const rows = $derived(roomRows(props.facts, scope()));
  // A DM's row shows its person, a group's two of its people's faces (a group's Avatar), not the room's.
  const entryOf = (roomId: string) => conversationEntries(props.me).get(roomId);
  const byRoom = $derived(waitsByRoom(props.me.waits));
  // A chat with a new message goes to the top, and the rows slide there (flipList.ts).
  let list = $state.raw<HTMLElement | null>(null);
  slideRows(
    () => list?.querySelectorAll<HTMLElement>(":scope > li") ?? [],
    () => rows.map((row) => row.room.id).join(),
  );
</script>

<nav
  hidden={props.hidden ?? false}
  data-home-chats={props.only ? undefined : kind()}
  aria-label={props.label ?? homeText(props.lang, "chats")}
  class="w-full px-2"
>
  <ul bind:this={list} class="m-0 list-none p-0">
    {#each rows as row (row.room.id)}<ChatRow
        {row}
        entry={entryOf(row.room.id)}
        waits={byRoom.get(row.room.id) ?? NO_WAITS}
        mentioned={props.mentioned?.has(row.room.id) ?? false}
        me={props.me}
        now={props.now}
        lang={props.lang}
        ago={props.ago}
        onnavigate={props.onnavigate}
        onmenu={props.onmenu}
      />{/each}
  </ul>
</nav>
