<script lang="ts">
  /** A text as it streams in: one word every 60ms, or every `step` times that. */
  let { text, step = 1 }: { text: string; step?: number } = $props();

  // One word every 60ms; a delay is a class, so each step is spelled out.
  const STREAM_DELAYS = [
    "[animation-delay:0ms]",
    "[animation-delay:60ms]",
    "[animation-delay:120ms]",
    "[animation-delay:180ms]",
    "[animation-delay:240ms]",
    "[animation-delay:300ms]",
    "[animation-delay:360ms]",
    "[animation-delay:420ms]",
    "[animation-delay:480ms]",
    "[animation-delay:540ms]",
    "[animation-delay:600ms]",
    "[animation-delay:660ms]",
    "[animation-delay:720ms]",
    "[animation-delay:780ms]",
    "[animation-delay:840ms]",
    "[animation-delay:900ms]",
    "[animation-delay:960ms]",
    "[animation-delay:1020ms]",
    "[animation-delay:1080ms]",
    "[animation-delay:1140ms]",
    "[animation-delay:1200ms]",
    "[animation-delay:1260ms]",
    "[animation-delay:1320ms]",
    "[animation-delay:1380ms]",
    "[animation-delay:1440ms]",
    "[animation-delay:1500ms]",
  ];
  const STREAM_WORD = "animate-stream-word motion-reduce:animate-none";
</script>

<!-- The space sits in its own block so it is a second text node, as in React; Chrome measures one merged node a hair narrower. -->
{#each text.split(" ") as word, index (index)}
  <span class={[STREAM_WORD, STREAM_DELAYS[index * step]]}
    >{word}{#if word}{" "}{/if}</span
  >
{/each}
