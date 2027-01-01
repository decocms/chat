<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { stream } from "../stage/stream";
  import type { CameraPreview } from "./cameraPreview.svelte";
  import { cameraSays, cameraWarning } from "./cameraPicture";
  import { descriptionTrack } from "./descriptionTrack";

  /** My camera's picture before it goes to the call. When it is nearly all black or has stopped, a warning is over it.
   *  Its state is also in words, for a person who does not see it: the status line, which a screen reader reads at each
   *  change, and the picture's own description (`kind="descriptions"`). */
  const { preview, t }: { preview: CameraPreview; t: Translate } = $props();
  const warning = $derived(
    preview.on ? cameraWarning(preview.picture, t) : undefined,
  );
  const says = $derived(cameraSays(preview, t));
</script>

<div data-camera-view class="relative">
  <!-- Muted: a camera's picture has no sound. On a phone on its side it is less high, so that the warning is in view. -->
  <video
    {@attach preview.watch}
    use:stream={preview.shown}
    autoplay
    playsinline
    muted
    aria-label={t("Prévia da sua câmera")}
    class="aspect-video max-h-[45dvh] w-full rounded-lg bg-muted object-contain"
    ><track kind="descriptions" default src={descriptionTrack(says)} /></video
  >
  <!-- The status line says the same words. -->
  {#if warning}<p
      aria-hidden="true"
      data-camera-warning={preview.picture}
      class="absolute inset-x-2 bottom-2 flex items-start gap-2 rounded-lg bg-call-chip px-3 py-2 text-sm text-call-foreground"
    >
      <Icon icon="alert-circle" size={16} class="mt-0.5 shrink-0" />{warning}
    </p>{/if}
  <p role="status" data-camera-says class="sr-only">{says}</p>
</div>
