<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { Attachment } from "./report.svelte";

  /** One file of the feedback: its picture, or an icon, with its upload over it. */
  let {
    file,
    removeLabel,
    onremove,
  }: {
    file: Attachment;
    removeLabel: string;
    onremove: (key: string) => void;
  } = $props();
  const remove = () => onremove(file.key);
</script>

<li
  class="relative flex size-16 items-center justify-center overflow-hidden rounded-lg bg-muted shadow-edge"
  title={file.error || file.name}
  data-feedback-attachment
>
  {#if file.preview}<img
      src={file.preview}
      alt={file.name}
      width="64"
      height="64"
      class="size-full object-cover"
    />{:else}<Icon
      icon={file.video ? "video-recorder" : "image-01"}
      class="size-5 text-muted-foreground"
    />{/if}
  {#if !file.id && !file.error}<span
      class="absolute inset-0 flex items-center justify-center bg-background/60"
      ><Spinner /></span
    >{/if}
  {#if file.error}<span
      class="absolute inset-0 flex items-center justify-center bg-destructive/15"
      ><Icon icon="alert-circle" class="size-5 text-destructive" /></span
    >{/if}
  <IconButton
    type="button"
    size="icon-xs"
    variant="secondary"
    class="absolute top-1 right-1 size-5 rounded-full [&_svg]:size-3"
    label={removeLabel}
    onclick={remove}><Icon icon="x" /></IconButton
  >
</li>
