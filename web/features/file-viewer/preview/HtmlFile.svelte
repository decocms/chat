<script lang="ts">
  /** An HTML page in its sandboxed frame: its scripts run with no access to the app. It takes all the height there is. */
  let {
    src,
    name,
    onready,
    onerror,
    onclose,
  }: {
    src: string;
    name: string;
    onready: () => void;
    onerror: () => void;
    onclose: () => void;
  } = $props();
  let frame = $state.raw<HTMLIFrameElement>();
  $effect(() => {
    const node = frame;
    return () => {
      if (node) node.src = "about:blank";
    };
  });
  /** Esc inside the page comes as a message: the focus is in there. */
  const escape = ({ data, source }: MessageEvent<unknown>) => {
    if (
      frame?.isConnected &&
      source === frame.contentWindow &&
      typeof data === "object" &&
      data !== null &&
      "vbViewer" in data &&
      data.vbViewer === "esc"
    )
      onclose();
  };
</script>

<svelte:window onmessage={escape} />

<iframe
  bind:this={frame}
  {src}
  title={name}
  sandbox="allow-scripts"
  referrerpolicy="no-referrer"
  onload={onready}
  {onerror}
  class="block w-full border-0 bg-background min-h-0 flex-1"
></iframe>
