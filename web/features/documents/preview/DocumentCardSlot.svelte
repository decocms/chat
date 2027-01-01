<script lang="ts">
  import type { AppTarget } from "../../apps/model";
  import RichNodes from "../../rich-text/RichNodes.svelte";
  import type { RichActions, RichNode } from "../../rich-text/types";
  import DeferredDocumentCard from "../DeferredDocumentCard.svelte";
  import type { Room } from "../../../../shared/room";
  /** A card written in the doc; its text as it is when it cannot be drawn. */
  let {
    source,
    node,
    room,
    lang,
    t,
    current,
    actions,
    openApp,
  }: {
    source: string;
    node: RichNode;
    room: Room;
    lang: string;
    t: (key: string) => string;
    /** Whether the doc that has the card is still the one on screen. */
    current: () => boolean;
    actions: RichActions;
    openApp: (target: AppTarget) => void;
  } = $props();
  const cardActions = () => ({ ...actions, openApp });
</script>

<div data-document-card class="contents">
  <DeferredDocumentCard
    {source}
    {room}
    actions={cardActions()}
    {t}
    {current}
    {lang}
    >{#snippet fallback()}<RichNodes
        nodes={[node]}
        {actions}
      />{/snippet}</DeferredDocumentCard
  >
</div>
