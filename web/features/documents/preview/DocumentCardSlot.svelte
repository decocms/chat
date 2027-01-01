<script lang="ts">
  import type { AppTarget } from "../../apps/model";
  import RichNodes from "../../rich-text/RichNodes.svelte";
  import type { RichNode } from "../../rich-text/types";
  import DeferredDocumentCard from "../DeferredDocumentCard.svelte";
  import type { DocumentScope } from "./scope.svelte";
  /** A card written in the doc; its text as it is when it cannot be drawn. */
  let {
    scope,
    source,
    node,
  }: { scope: DocumentScope; source: string; node: RichNode } = $props();
  const openApp = (target: AppTarget) => {
    if (scope.current()) scope.props.openApp?.(target);
  };
  const actions = () => ({ ...scope.actions, openApp });
</script>

<div data-document-card class="contents">
  <DeferredDocumentCard
    {source}
    room={scope.props.room}
    actions={actions()}
    t={scope.props.taskProps.vb.t}
    current={scope.current}
    lang={scope.props.lang}
    >{#snippet fallback()}<RichNodes
        nodes={[node]}
        actions={scope.actions}
      />{/snippet}</DeferredDocumentCard
  >
</div>
