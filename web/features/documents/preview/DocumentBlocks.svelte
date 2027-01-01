<script lang="ts">
  import { get } from "svelte/store";
  import RichNodes from "../../rich-text/RichNodes.svelte";
  import type { RichNode } from "../../rich-text/types";
  import { createDocumentAppAuthority } from "../appMarkers";
  import Mermaid from "../Mermaid.svelte";
  import { documentCardSource, mermaidSource } from "../preview";
  import type { Blocks } from "./blocks.svelte";
  import DocumentAppSlot from "./DocumentAppSlot.svelte";
  import DocumentCardSlot from "./DocumentCardSlot.svelte";
  import DocumentTasks from "./DocumentTasks.svelte";
  import type { DocumentScope } from "./scope.svelte";
  import type { Snippet } from "svelte";
  /** The doc's blocks: text, diagrams, and in the text its apps, cards and task list. */
  let {
    scope,
    blocks,
    source,
    tableCards,
    beforeTasks,
  }: {
    scope: DocumentScope;
    blocks: Blocks;
    /** The Markdown that the blocks came from. */
    source: string;
    tableCards: boolean;
    beforeTasks: Snippet;
  } = $props();
  const appCurrent = createDocumentAppAuthority(
    () => get(scope.owner.state).text,
    () => scope.current(),
  );
  const look = (node: RichNode) =>
    node.kind === "text" ? "whitespace-pre-wrap break-words" : "min-w-0";
  const parts = () => ({
    taskSlot,
    appSlot,
    cardSlot,
    appKey: blocks.appKey,
    cardSource: documentCardSource,
    tableCards,
    lang: scope.props.lang,
  });
</script>

{#snippet taskSlot()}<DocumentTasks {scope} />{/snippet}
{#snippet appSlot(slot: number)}{@const marker = blocks.marker(slot)}
  {#if scope.props.apps && marker}<DocumentAppSlot
      {scope}
      apps={scope.props.apps}
      {marker}
      {source}
      current={appCurrent}
    />{/if}{/snippet}
{#snippet cardSlot(card: string, node: RichNode)}<DocumentCardSlot
    {scope}
    source={card}
    {node}
  />{/snippet}

{#each blocks.list as block, index (blocks.key(block, index))}
  {#if "tasks" in block}{@render beforeTasks()}
    <DocumentTasks {scope} />
  {:else}{@const diagram = mermaidSource(block.node)}{#if diagram !== null}<div
        data-document-diagram
      >
        <Mermaid
          source={diagram}
          context={blocks.context}
          actions={scope.actions}
          lang={scope.props.lang}
        />
      </div>{:else}<div class={look(block.node)}>
        <RichNodes nodes={[block.node]} actions={scope.actions} doc={parts()} />
      </div>{/if}{/if}
{/each}
