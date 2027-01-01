<script lang="ts">
  import RichNodes from "../../rich-text/RichNodes.svelte";
  import type { RichNode } from "../../rich-text/types";
  import Mermaid from "../Mermaid.svelte";
  import { documentCardSource, mermaidSource } from "../preview";
  import type { Blocks } from "./blocks.svelte";
  import DocumentAppSlot from "./DocumentAppSlot.svelte";
  import DocumentCardSlot from "./DocumentCardSlot.svelte";
  import DocumentTasks from "./DocumentTasks.svelte";
  import type { DocumentScope } from "./scope.svelte";
  import type { Snippet } from "svelte";
  import type { DocumentProps } from "../types";
  /** The doc's blocks: text, diagrams, and in the text its apps, cards and task list. */
  let {
    scope,
    props,
    blocks,
    source,
    tableCards,
    beforeTasks,
  }: {
    scope: DocumentScope;
    props: DocumentProps;
    blocks: Blocks;
    /** The Markdown that the blocks came from. */
    source: string;
    tableCards: boolean;
    beforeTasks: Snippet;
  } = $props();
  const look = (node: RichNode) =>
    node.kind === "text" ? "whitespace-pre-wrap break-words" : "min-w-0";
  const parts = () => ({
    taskSlot,
    appSlot,
    cardSlot,
    appKey: blocks.appKey,
    cardSource: documentCardSource,
    tableCards,
    lang: props.lang,
  });
</script>

{#snippet taskSlot()}<DocumentTasks
    tasks={scope.taskProps}
    epic={scope.epicId}
  />{/snippet}
{#snippet appSlot(slot: number)}{@const marker = blocks.marker(slot)}
  {#if props.apps && marker}<DocumentAppSlot
      apps={props.apps}
      {marker}
      {source}
      current={scope.appCurrent}
      onopen={scope.openApp}
      onrewrite={scope.rewrite}
    />{/if}{/snippet}
{#snippet cardSlot(card: string, node: RichNode)}<DocumentCardSlot
    source={card}
    {node}
    room={props.room}
    lang={props.lang}
    t={props.taskProps.vb.t}
    current={scope.current}
    actions={scope.actions}
    openApp={scope.openApp}
  />{/snippet}

{#each blocks.list as block, index (blocks.key(block, index))}
  {#if "tasks" in block}{@render beforeTasks()}
    <DocumentTasks tasks={scope.taskProps} epic={scope.epicId} />
  {:else}{@const diagram = mermaidSource(block.node)}{#if diagram !== null}<div
        data-document-diagram
      >
        <Mermaid
          source={diagram}
          context={blocks.context}
          actions={scope.actions}
          lang={props.lang}
        />
      </div>{:else}<div class={look(block.node)}>
        <RichNodes nodes={[block.node]} actions={scope.actions} doc={parts()} />
      </div>{/if}{/if}
{/each}
