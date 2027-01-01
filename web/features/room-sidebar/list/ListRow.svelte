<script lang="ts">
  import type { MenuPoint } from "../../app-navigation/roomMenuTrigger";
  import ThreadRow from "../ThreadRow.svelte";
  import type { RowBridge } from "./list.svelte";
  import { wrapClass } from "./rowClass";
  import type { RowView } from "./views";
  /** A thread of the room in its list. It reads only its own view: what happens in another thread does not draw it. */
  let { row, bridge }: { row: RowView; bridge: RowBridge } = $props();
  const open = () => bridge.open(row.id);
  const menu = (trigger: HTMLElement, point?: MenuPoint) =>
    bridge.menu(row, trigger, point);
</script>

<div
  data-inbox-wrap={row.id}
  data-leaving={row.out || undefined}
  class={wrapClass(row.out, row.fresh)}
>
  <div class="min-h-0 overflow-hidden">
    <ThreadRow
      data-inbox-row={row.id}
      selected={row.selected}
      title={row.title}
      at={row.at}
      strong={row.strong}
      done={row.done}
      progress={row.progress}
      creator={row.creator}
      last={row.last}
      replies={row.replies}
      about={row.about}
      draft={row.draft}
      ask={row.ask}
      lang={row.lang}
      tile={row.tile}
      data-inbox-waiting={row.ask?.kind}
      badge={row.badge}
      me={row.me}
      name={bridge.name}
      avatarVersion={bridge.avatarVersion}
      ago={bridge.ago}
      t={row.t}
      onopen={open}
      menu={row.seen === null ? undefined : menu}
      menuOpen={row.menuOpen}
      shortcut={row.shortcut}
    />
  </div>
</div>
