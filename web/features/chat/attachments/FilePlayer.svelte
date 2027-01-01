<script lang="ts">
  import type { Attachment } from "../../../../shared/room";
  import { kb } from "../../../app/panels";
  /** A sound or a video in a message: its player, and under it the name and the size, a link that downloads it. */
  let { file, url }: { file: Attachment; url: string } = $props();
</script>

{#snippet download()}<a
    href={url}
    target="_blank"
    rel="noopener"
    download={file.name}
    class="block break-words text-xs text-foreground underline decoration-current/35 underline-offset-4 hover:decoration-current"
    >{file.name} · {kb(file.size)}</a
  >{/snippet}

{#if file.type.startsWith("audio/")}<div class="max-w-full space-y-1">
    <audio
      controls
      data-message-audio
      preload="metadata"
      src={url}
      class="max-w-full"
    ></audio>{@render download()}
  </div>
{:else}<div data-message-video class="max-w-[min(420px,100%)] space-y-1">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video
      controls
      preload="metadata"
      src={url}
      class="block max-h-[320px] max-w-full rounded-control border border-border"
    ></video>{@render download()}
  </div>{/if}
