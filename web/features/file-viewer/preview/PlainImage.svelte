<script lang="ts">
  let {
    src,
    alt,
    onready,
    onerror,
  }: {
    src: string;
    alt: string;
    onready: () => void;
    onerror: () => void;
  } = $props();
  let image = $state.raw<HTMLImageElement>();
  // A file you left stops loading.
  $effect(() => {
    const node = image;
    return () => node?.removeAttribute("src");
  });
</script>

<img
  bind:this={image}
  {src}
  {alt}
  onload={onready}
  {onerror}
  class="mx-auto block max-h-[70dvh] max-w-full object-contain"
/>
