<script lang="ts">
  /** An image beside the chat. Nobody knows its size before the browser has read it, so its largest place waits for it,
   *  and then it takes its own. Its pixels are at the top of that place from the start, at their own size: they do not
   *  move when the place closes around them. */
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
  let image = $state.raw<HTMLImageElement>(),
    size = $state.raw<{ width: number; height: number }>();
  // A file you left stops loading.
  $effect(() => {
    const node = image;
    return () => node?.removeAttribute("src");
  });
  function loaded() {
    if (image)
      size = { width: image.naturalWidth, height: image.naturalHeight };
    onready();
  }
</script>

<img
  bind:this={image}
  {src}
  {alt}
  width={size?.width}
  height={size?.height}
  onload={loaded}
  {onerror}
  class={[
    "mx-auto block max-h-[70dvh] max-w-full object-scale-down object-top",
    size ? "h-auto w-auto" : "h-[70dvh] w-full",
  ]}
/>
