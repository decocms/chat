<script lang="ts" module>
  import type { SearchRow } from "../../app-navigation/searchRows";

  /** The mark of a row whose room you do not have. */
  const markOf = (group: SearchRow["group"]) =>
    group === "link"
      ? "link-01"
      : group === "epics"
        ? "target-04"
        : "message-circle-01";
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { MeResult } from "../../../../shared/schemas";
  import { createApplicationCopy } from "../../application/copy";
  import InboxRow from "../../room-sidebar/InboxRow.svelte";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { HomeLanguage } from "../copy";
  import { dmEntry, roomIcon, targetHref, type RoomTarget } from "../model";
  /** A thread, a message or a pasted link that the search found: the list's row, with its room's avatar. */
  let {
    row,
    me,
    lang,
    ago,
    onopen,
  }: {
    row: SearchRow;
    me: MeResult;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onopen: (target: RoomTarget) => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  const room = $derived(
    row.room ?? me.books.find((book) => book.id === row.target.roomId),
  );
  const dm = $derived(room?.dm ? dmEntry(me, room.id) : undefined);
  const message = () => row.group === "messages";
  const open = () => onopen(row.target);
</script>

<li>
  <InboxRow
    data-home-search-hit={row.group}
    href={targetHref(row.target)}
    title={message() ? row.detail : row.title}
    time={row.ts ? ago(row.ts) : null}
    muted={row.done}
    done={row.done}
    preview={{ text: message() ? row.title : row.detail, who: null }}
    {t}
    labels={{ you: t("Você") }}
    onopen={open}
  >
    {#snippet avatar()}{#if room}<RoomAvatar
          size="base"
          title={dm ? dm.name : (room.title ?? "deco.chat")}
          icon={roomIcon(room)}
          person={dm}
          {lang}
          surface="background"
        />{:else}<span
          class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
          ><Icon icon={markOf(row.group)} class="size-5" /></span
        >{/if}{/snippet}
  </InboxRow>
</li>
