<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import { createFold } from "./fold/fold.svelte";
  import FoldToggle from "./fold/FoldToggle.svelte";
  /** The body of a message. A long one is folded at a limit, with a line under it that opens it. */
  const props: {
    children: Snippet;
    article: HTMLElement | undefined;
    enabled: boolean;
    selecting: boolean;
    t: ChatBridge["t"];
  } = $props();
  const id = $props.id();
  const fold = createFold(() => props);
</script>

<div
  {id}
  data-message-fold
  data-message-collapsed={(fold.foldable && fold.capped) || undefined}
  {@attach fold.viewport}
  ontransitionend={fold.transitionEnd}
  class={[
    // The clip below sat flush with the message, so it cut the edge (a 1px box-shadow) and the focus ring (outline
    // 2px, offset 2px) of a button at the body's side, top or foot: an agent's choices, a permission's Aprovar
    // (Gimenes, df22340d msg 3618). The viewport reaches 4px out (-m-1) and the content pads it back (p-1): the text
    // stays where it was, and the clip has room for the ring. The cap counts the 8px (107 = 105 + 2).
    "-m-1",
    props.enabled && "relative",
    (fold.capped || fold.moving) && "overflow-clip",
    fold.capped &&
      "max-h-107 supports-[block-size:calc-size(auto,min(size,1px))]:max-h-none supports-[block-size:calc-size(auto,min(size,1px))]:[block-size:calc-size(auto,min(size,calc(var(--spacing)*107)))]",
    props.enabled &&
      fold.expanded &&
      "supports-[block-size:calc-size(auto,min(size,1px))]:[block-size:calc-size(auto,size)]",
    fold.moving &&
      "transition-[block-size] duration-320 ease-[cubic-bezier(.22,.78,.23,1)] motion-reduce:transition-none",
    fold.foldable &&
      fold.capped &&
      "mask-[linear-gradient(to_bottom,#000_calc(100%-3.5rem),transparent)]",
  ]}
>
  {#if props.enabled}<span
      data-message-fold-limit
      {@attach fold.limit}
      aria-hidden="true"
      class="pointer-events-none invisible absolute top-0 h-107 w-0"
    ></span>{/if}
  <div
    {@attach fold.content}
    data-message-fold-content
    tabindex={fold.foldable && fold.expanded ? -1 : undefined}
    class="flow-root space-y-1 p-1 focus-visible:outline-2 focus-visible:outline-ring"
  >
    {@render props.children()}
  </div>
</div>
{#if fold.foldable}<FoldToggle
    controls={id}
    expanded={fold.expanded}
    attach={fold.button}
    t={props.t}
    ontoggle={fold.toggle}
  />{/if}
