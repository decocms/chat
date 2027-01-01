<script lang="ts">
  import FieldChip from "./FieldChip.svelte";
  import { MENTION, mirrorClass } from "./look";
  import type { Part } from "./parts";
  /** The field's text again, behind it: the mentions in the chat's purple, and the links as their chips. It has the same
   *  type as the field, so each glyph sits under the textarea's own (transparent) one. */
  let {
    parts,
    styled,
    ref = $bindable(null),
  }: {
    parts: readonly Part[];
    /** There is something to draw in color. */
    styled: boolean;
    ref?: HTMLElement | null;
  } = $props();
</script>

<div
  bind:this={ref}
  aria-hidden="true"
  data-mention-mirror
  class={mirrorClass(styled)}
>
  {#if styled}{#each parts as part, index (index)}{#if part.kind === "text"}{part.text}{:else if part.kind === "mention"}<mark
          data-field-mention
          class={MENTION}>{part.text}</mark
        >{:else if part.token.mark.kind === "mention"}<!-- A mention link: the purple @name, as a typed mention looks. --><mark
          data-field-mention
          data-field-chip={part.token.kind}
          data-field-link={part.token.url}
          class={MENTION}>{part.text}</mark
        >{:else}<FieldChip token={part.token} />{/if}{/each}{/if}&#8203;
</div>
