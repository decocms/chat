<script lang="ts">
  import { macKeys } from "../../app-navigation/shortcut";
  import type { InboxRow } from "../inbox";
  import { dismissSeenId } from "../threadAsk";
  import { rowShortcut } from "../threadRow";
  import ThreadRow from "../ThreadRow.svelte";
  import { aboutOf, askOf, badgeOf, lastOf, tileOf } from "./facts";
  import type { ThreadList } from "./list.svelte";
  import { wrapClass } from "./rowClass";
  import type { InboxListProps } from "./types";
  /** A thread of the room in its list. */
  let {
    row,
    list,
    at,
  }: { row: InboxRow; list: ThreadList; at: InboxListProps } = $props();
  const id = () => row.epic.id;
  const out = () => list.rows.isLeaving(id());
  const ask = $derived.by(() => askOf(row, at.vb));
  const draft = () => (at.thread === id() ? undefined : at.drafts?.get(id()));
  const open = () => at.onopen(id());
  const menu = () =>
    out()
      ? undefined
      : at.onmenu?.(
          id(),
          dismissSeenId({ ask, lastId: row.lastId }, draft()),
          row.at,
        );
  function shortcut() {
    const digit = list.digitOf(id());
    return digit ? rowShortcut(digit, macKeys, at.vb.t) : null;
  }
</script>

<div
  data-inbox-wrap={row.epic.id}
  data-leaving={out() || undefined}
  class={wrapClass(out(), list.rows.isFresh(row.epic.id))}
>
  <div class="min-h-0 overflow-hidden">
    <ThreadRow
      data-inbox-row={row.epic.id}
      selected={at.thread === row.epic.id}
      title={row.epic.title}
      at={row.at}
      strong={at.vb.boldIn(row.epic.id)}
      done={row.done}
      progress={row.progress}
      creator={row.creator}
      last={lastOf(row)}
      replies={row.unloaded}
      about={aboutOf(row, at.vb)}
      draft={draft()}
      {ask}
      lang={at.lang}
      tile={tileOf(at.room, at.roomIcon)}
      data-inbox-waiting={ask?.kind}
      badge={badgeOf(row, at.vb)}
      me={at.room.me}
      name={at.vb.name}
      avatarVersion={at.vb.avatarVersion}
      ago={at.vb.ago}
      t={at.vb.t}
      onopen={open}
      menu={menu()}
      menuOpen={at.menuThread === row.epic.id}
      shortcut={shortcut()}
    />
  </div>
</div>
