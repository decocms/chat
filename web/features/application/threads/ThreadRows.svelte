<script lang="ts">
  import { slideRows } from "../../../lib/components/slideRows.svelte";
  import type { LeavingRows } from "./leaving.svelte";
  import type { InboxLines } from "./lines.svelte";
  import ListRow from "./ListRow.svelte";
  import type { RowMenu } from "./rowMenu.svelte";
  import { drawnRows } from "./rows";
  import { RowShortcuts } from "./shortcuts.svelte";
  import ThreadLine from "./ThreadLine.svelte";
  import type { ThreadInboxProps } from "./types";
  /** The rows of the Inbox's list as drawn: each slides to its new place, and the first ones have a shortcut. */
  const props: {
    /** What the page gave the list. */
    list: ThreadInboxProps;
    lines: InboxLines;
    leaving: LeavingRows;
    menu: RowMenu;
  } = $props();
  let box = $state.raw<HTMLElement | null>(null);
  slideRows(
    () => drawnRows(box),
    () => props.lines.all.map((line) => line.key).join(),
  );
  const shortcuts = new RowShortcuts(() => ({
    on: !!props.list.keys,
    list: box,
    lines: props.lines.all,
    leaving: props.leaving,
    t: props.list.t,
  }));
</script>

<svelte:window onkeydown={shortcuts.keydown} />

<div data-thread-inbox bind:this={box} class="flex min-w-0 flex-col">
  {#each props.lines.all as entry (entry.key)}
    <ListRow
      key={entry.key}
      leaving={props.leaving.has(entry.key)}
      closing={props.leaving.closing(entry.key)}
    >
      {#if entry.kind === "thread"}<ThreadLine
          row={entry.row}
          look={props.list}
          draft={props.list.drafts?.get(entry.key)}
          selected={props.list.selected === entry.key}
          shortcut={shortcuts.of(entry.key)}
          menu={props.menu.of(entry.row)}
          menuOpen={props.menu.isOpen(entry.key)}
          onopen={props.list.onopen}
        />{:else}{@render props.list.conversation?.(
          entry.key,
          shortcuts.of(entry.key),
        )}{/if}</ListRow
    >{/each}
</div>
