<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Arrangement } from "./arrange";
  import { composerClass } from "./look";

  /** The composer's row, with what came back after you wrote while a pane hides the chat. */
  let {
    now,
    node = $bindable(),
    height = $bindable(),
    focusPeek,
    children,
  }: {
    now: Arrangement;
    node: HTMLElement | null;
    height: number;
    focusPeek: Snippet | undefined;
    children: Snippet;
  } = $props();
</script>

<div
  bind:this={node}
  bind:offsetHeight={height}
  inert={now.overlay || (now.sheeted && !now.underDoc && !now.underPane)}
  data-room-composer
  class={composerClass(now)}
>
  {#if now.focus}{@render focusPeek?.()}{:else if now.underDoc || (now.underPane && now.composing)}<div
      class="flex justify-center px-3 py-1 empty:hidden"
    >
      {@render focusPeek?.()}
    </div>{/if}
  {@render children()}
</div>
