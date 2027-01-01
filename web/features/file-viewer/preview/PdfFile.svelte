<script lang="ts">
  /** A PDF in the browser's own reader. It takes all the height there is. */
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
  let frame = $state.raw<HTMLIFrameElement>();
  $effect(() => {
    const node = frame;
    return () => {
      if (node) node.src = "about:blank";
    };
  });
</script>

<iframe
  bind:this={frame}
  {src}
  title={name}
  referrerpolicy="no-referrer"
  onload={onready}
  {onerror}
  class="block w-full border-0 bg-background min-h-0 flex-1"
></iframe>
