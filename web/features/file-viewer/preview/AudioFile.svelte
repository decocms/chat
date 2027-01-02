<script lang="ts">
  let {
    src,
    name,
    captions,
    captionsLabel,
    onready,
    onerror,
  }: {
    src: string;
    name: string;
    /** What is said in it, when the app has its words: a sound without them has no track, never an empty one. */
    captions?: string;
    captionsLabel: string;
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
  >{#if captions}<track
      kind="captions"
      default
      label={captionsLabel}
      src={captions}
    />{/if}</audio
>
