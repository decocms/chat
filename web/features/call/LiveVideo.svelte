<script lang="ts">
  import type { HTMLVideoAttributes } from "svelte/elements";
  import { descriptionTrack } from "./descriptionTrack";
  import { stream } from "./stream";

  /** A live picture with no sound (a camera), and what it shows in words, for a person who does not see it. The words
   *  are announced each time they change. They are also the picture's own description (`kind="descriptions"`). */
  let {
    source,
    says,
    ...rest
  }: Omit<HTMLVideoAttributes, "src" | "children"> & {
    source: MediaStream | null;
    /** What the picture shows now, in full sentences. */
    says: string;
  } = $props();
</script>

<!-- Muted: a camera's picture has no sound. -->
<video {...rest} use:stream={source} autoplay playsinline muted
  ><track kind="descriptions" default src={descriptionTrack(says)} /></video
>
<p role="status" data-live-video-says class="sr-only">{says}</p>
