<script lang="ts" module>
  import { SvelteSet } from "svelte/reactivity";
  /** The picture URLs that answered an error (404: none set): their tile stays, one request per page. */
  const failed = new SvelteSet<string>();
</script>

<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";

  /**
   * A webhook's face: its uploaded picture, else the one default tile every webhook without a picture has (the link
   * icon on the primary color). The dialog and the chat draw this same component, so both show the same default. A
   * picture that fails to load (a 404: none set) leaves the tile.
   */
  let {
    src,
    size = "md",
    class: className,
    ...rest
  }: {
    src?: string | null;
    size?: "md" | "lg";
    class?: string;
    [key: string]: unknown;
  } = $props();
  const box = $derived(
    size === "lg" ? "size-14 rounded-xl" : "size-10 rounded-lg",
  );
</script>

<span
  data-hook-face
  aria-hidden="true"
  class={cn(
    "flex shrink-0 items-center justify-center overflow-hidden bg-primary text-primary-foreground",
    box,
    className,
  )}
  {...rest}
  >{#if src && !failed.has(src)}<img
      {src}
      alt=""
      data-webhook-picture
      class="size-full object-cover"
      onerror={() => failed.add(src)}
    />{:else}<Icon icon="link-01" size={size === "lg" ? 28 : 20} />{/if}</span
>
