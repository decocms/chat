<script lang="ts">
  // One row of an inbox: a thread (always through ThreadRow, in a room and in the Inbox) or a DM (DmNav). The thread
  // passes its task count and status tooltip; a DM is the simple variant, with neither. A thread that
  // waits on you (`ask`) says why in the row; what is asked and what to do next are in its tooltip.
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import StateBadge from "../waits/StateBadge.svelte";
  import { dataAttributes, tipLines } from "./row/row";
  import RowBox from "./row/RowBox.svelte";
  import RowFace from "./row/RowFace.svelte";
  import RowPreview from "./row/RowPreview.svelte";
  import RowTip from "./row/RowTip.svelte";
  import RowTitle from "./row/RowTitle.svelte";
  import type { InboxRowProps } from "./row/types";
  const props: InboxRowProps = $props();
  const tipped = () => !!props.tip?.length;
  const lines = $derived(tipLines(props));
  const data = $derived(dataAttributes(props));
</script>

{#snippet body()}
  <RowFace
    avatar={props.avatar}
    done={!!props.done}
    hint={props.shortcut?.hint}
  />
  <span class="relative z-[1] flex min-w-0 flex-1 flex-col gap-0.5">
    <RowTitle
      title={props.title}
      pinned={props.pinned}
      count={props.count}
      countTitled={!tipped()}
      time={props.time}
      strong={props.strong}
      muted={props.muted}
    />
    <!-- One fixed height with or without the 18px badge: opening a DM drops its count, and the rows under it must
         not move up 2px (Gimenes: Inbox ↔ Você shifted the list). -->
    <span
      data-inbox-preview-line
      class="flex h-[18px] min-w-0 items-center gap-1.5"
    >
      {#if props.pending}<Skeleton class="h-3 w-3/4" />{:else}<RowPreview
          place={props.place}
          reason={props.ask?.reason}
          draft={props.draft}
          preview={props.preview}
          you={props.labels.you}
        />{/if}
      {#if props.end}{@render props.end()}{:else}{#if props.badge}<StateBadge
            input={props.badge}
            t={props.t}
            tooltip={!tipped()}
          />{/if}{#if props.done}<span class="text-xs text-muted-foreground"
            >✓</span
          >{/if}{/if}
    </span>
  </span>
{/snippet}

{#snippet row(trigger: Record<string, unknown>)}<RowBox
    href={props.href}
    selected={props.selected}
    keys={props.shortcut?.aria}
    menu={props.menu}
    menuOpen={props.menuOpen}
    attributes={{ ...data, ...trigger }}
    onopen={props.onopen}>{@render body()}</RowBox
  >{/snippet}

{#if tipped()}<RowTip
    {lines}
    disabled={!!props.menuOpen}
    {row}
  />{:else}{@render row({})}{/if}
