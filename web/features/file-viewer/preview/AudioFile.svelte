<script lang="ts">
  let {
    src,
    name,
    onready,
    onerror,
  }: {
    src: string;
    name: string;
    onready: () => void;
    onerror: () => void;
  } = $props();
  let audio = $state.raw<HTMLAudioElement>();
  // A file you left stops: its sound, and its download.
  $effect(() => {
    const node = audio;
    return () => {
      if (!node) return;
      node.pause();
      node.removeAttribute("src");
      node.load();
    };
  });
</script>

<audio
  bind:this={audio}
  {src}
  controls
  preload="metadata"
  onloadedmetadata={onready}
  {onerror}
  aria-label={name}
  class="mx-auto block w-full max-w-xl"
></audio>
