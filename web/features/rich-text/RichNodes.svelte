<script lang="ts">
  import type { RichActions, RichDocument, RichNode } from "./types";
  import { HTML_NS } from "./allowlist";
  import { hasMissingFileReference } from "./fileIndex";
  import CodeBlock from "./CodeBlock.svelte";
  import DocTableCards from "./DocTableCards.svelte";
  import { nodeKey } from "./nodeKey";
  import { elementClass, VOID_TAGS } from "./look";
  import RichAgentMention from "./RichAgentMention.svelte";
  import RichLink from "./RichLink.svelte";
  import RichMention from "./RichMention.svelte";
  import { tableShape } from "./tableShape";
  import type { Room } from "../../../shared/room";
  let {
    nodes,
    actions,
    room = null,
    t = (text: string) => text,
    doc,
  }: {
    nodes: readonly RichNode[];
    actions: RichActions;
    /** The open room: a chip for a link to one of its messages or threads needs no request. */
    room?: Room | null;
    t?: (text: string, vars?: Record<string, string | number>) => string;
    /** What a doc draws inside its text. Never in a message, a question or a file preview. */
    doc?: RichDocument;
  } = $props();
  const missingFile = $derived(hasMissingFileReference(nodes));
  const key = (node: RichNode, index: number) =>
    nodeKey(node, index, doc?.appKey);
  $effect(() => {
    if (missingFile) actions.ensureFileIndex?.();
  });
</script>

{#snippet content(items: readonly RichNode[])}
  {#each items as node, index (key(node, index))}
    {@const documentCard = doc?.cardSource(node) ?? null}
    {#if node.kind === "text"}{node.text}
    {:else if node.kind === "mention"}<RichMention
        {node}
        ondm={actions.openPerson}
      />
    {:else if node.kind === "agent-mention"}<RichAgentMention
        {node}
        {room}
        {t}
        ondm={actions.openPerson}
      />
    {:else if node.kind === "link"}<RichLink {node} {actions} {room} {t}
        >{@render content(node.children)}</RichLink
      >
    {:else if documentCard !== null && doc}{@render doc.cardSlot(
        documentCard,
        node,
      )}
    {:else if node.documentTaskSlot}{@render doc?.taskSlot()}
    {:else if node.documentAppSlot !== undefined && doc}{@render doc.appSlot(
        node.documentAppSlot,
      )}
    {:else if node.namespace === HTML_NS && VOID_TAGS.has(node.tag)}<svelte:element
        this={node.tag}
        xmlns={node.namespace}
        {...node.attrs}
        class={elementClass(node.tag, node.namespace, node.attrs)}
      />
    {:else if node.namespace === HTML_NS && node.tag === "pre"}<CodeBlock
        attrs={node.attrs}
        language={node.language}
        class={elementClass(node.tag, node.namespace, node.attrs)}
        {t}>{@render content(node.children)}</CodeBlock
      >
    {:else if doc?.tableCards && node.namespace === HTML_NS && tableShape(node)}<DocTableCards
        {node}
        lang={doc.lang}
        cell={content}
        >{#snippet grid()}{@render element(node)}{/snippet}</DocTableCards
      >
    {:else}{@render element(node)}{/if}
  {/each}
{/snippet}
{#snippet element(node: Extract<RichNode, { kind: "element" }>)}<svelte:element
    this={node.tag}
    xmlns={node.namespace}
    {...node.attrs}
    data-code-language={node.language}
    class={elementClass(node.tag, node.namespace, node.attrs)}
    >{#if node.task !== undefined}<span
        aria-hidden="true"
        class="mr-1 font-mono">{node.task ? "☑" : "☐"}</span
      >{/if}{@render content(node.children)}</svelte:element
  >{/snippet}
{@render content(nodes)}
