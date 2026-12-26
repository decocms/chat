<script lang="ts">
  // One reaction's emoji: the emoji itself, or a company's custom emoji (shared/customEmoji.ts) as its picture, at the
  // size the caller gives. A picture that does not load (the company removed it) shows its :name:.
  import {
    customEmojiUrl,
    parseCustomEmoji,
  } from "../../../shared/customEmoji";
  let { emoji, class: size = "size-5" }: { emoji: string; class?: string } =
    $props();
  const custom = $derived(parseCustomEmoji(emoji));
  let broken = $state(false);
</script>

{#if custom && !broken}<img
    src={customEmojiUrl(custom.org, custom.name)}
    alt={`:${custom.name}:`}
    draggable="false"
    data-custom-emoji={custom.name}
    class={["inline-block object-contain align-middle", size]}
    onerror={() => (broken = true)}
  />{:else if custom}<span class="text-xs">:{custom.name}:</span
  >{:else}{emoji}{/if}
