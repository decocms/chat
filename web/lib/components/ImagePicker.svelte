<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../studio/Icon.svelte";
  import Spinner from "../studio/Spinner.svelte";
  import { cn } from "../studio/cn";
  import { carriesImage, droppedImage, pictureRound } from "./imagePicker";

  /**
   * A picture you change: a person's photo or a room's icon. The picture is a
   * button with a camera badge on its corner (the same on desktop and phones).
   * A click opens the file picker; an image dropped on the picture is taken
   * too. The caller draws the picture (`children`), converts the file and
   * saves it (`onfile`), and says when it is `busy`.
   */
  const props: {
    /** The button's name, e.g. "Change icon". */
    label: string;
    /** The text while a file is over the picture, e.g. "Drop to upload". */
    dropLabel: string;
    /** The picture's shape: a person is a circle, a room is a square. */
    shape?: "circle" | "square";
    /** The file types the picker offers: PNG, JPEG and WebP when the caller does not say. */
    accept?: string;
    busy?: boolean;
    disabled?: boolean;
    /** The id of the hidden file input. */
    id?: string;
    class?: string;
    /** A file the person chose or dropped. `event` is the change or the drop. */
    onfile(file: File, event: Event): void;
    children: Snippet;
  } = $props();
  let input = $state.raw<HTMLInputElement | null>(null),
    depth = $state(0);
  const off = $derived(props.disabled || props.busy),
    over = $derived(depth > 0 && !off),
    round = $derived(pictureRound(props.shape));
  function pick(event: { currentTarget: HTMLElement }) {
    if (!off && event.currentTarget.isConnected) input?.click();
  }
  function takeChosen(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file && event.currentTarget.isConnected) props.onfile(file, event);
  }
  function countEnter(event: DragEvent) {
    if (off || !carriesImage(event)) return;
    event.preventDefault();
    depth++;
  }
  function allowDrop(event: DragEvent) {
    if (off || !carriesImage(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }
  function countLeave() {
    if (depth > 0) depth--;
  }
  function takeDropped(event: DragEvent & { currentTarget: HTMLElement }) {
    event.preventDefault();
    depth = 0;
    const file = droppedImage(event);
    if (!off && file && event.currentTarget.isConnected)
      props.onfile(file, event);
  }
</script>

<button
  type="button"
  aria-label={props.label}
  title={props.label}
  disabled={off}
  aria-busy={props.busy || undefined}
  data-image-picker
  data-drag={over || undefined}
  class={cn(
    "group/picker relative inline-flex shrink-0 cursor-pointer border-0 bg-transparent p-0 outline-none disabled:cursor-default",
    round,
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    props.class,
  )}
  onclick={pick}
  ondragenter={countEnter}
  ondragover={allowDrop}
  ondragleave={countLeave}
  ondrop={takeDropped}
>
  {@render props.children()}
  {#if over || props.busy}<span
      aria-hidden="true"
      class={cn(
        "pointer-events-none absolute inset-0 flex items-center justify-center",
        round,
        over
          ? "bg-primary/80 text-primary-foreground outline-2 outline-offset-2 outline-primary outline-dashed"
          : "bg-foreground/50 text-background",
      )}
      >{#if props.busy}<Spinner size="sm" />{:else}<Icon
          icon="upload-01"
          size={16}
        />{/if}</span
    >{/if}
  <span
    aria-hidden="true"
    class="pointer-events-none absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-xs transition-transform duration-150 group-hover/picker:scale-110 group-disabled/picker:opacity-60 motion-reduce:transition-none"
    ><Icon icon="camera-01" size={11} /></span
  >
  {#if over}<span class="sr-only" role="status">{props.dropLabel}</span>{/if}
  <input
    bind:this={input}
    id={props.id}
    type="file"
    accept={props.accept ?? "image/png,image/jpeg,image/webp"}
    aria-label={props.label}
    class="hidden"
    disabled={off}
    onchange={takeChosen}
  />
</button>
