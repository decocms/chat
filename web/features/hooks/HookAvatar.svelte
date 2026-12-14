<script lang="ts" module>
  import { SvelteSet } from "svelte/reactivity";
  /** The picture URLs that answered an error (404: none set): their tile stays, one request per page. */
  const failed = new SvelteSet<string>();
  /** A picture was set or changed: its URL (versioned or not) may be tried again, in the chat too (the chat's URL has no
   *  `?v=`, so a 404 from before the upload would hide it until a reload). */
  export const forgetPicture = (url: string) =>
    failed.delete(url.split("?")[0]);
</script>

<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";

  /**
   * A webhook's face: its uploaded picture, else the one default tile every webhook without a picture has (the zap
   * icon on the primary color, the webhooks' icon everywhere; the link icon is for links). The dialog and the chat draw this same component, so both show the same default. A
   * picture that fails to load (a 404: none set) leaves the tile.
   */
  let {
    src,
    size = "md",
    class: className,
    ...rest
  }: {
    src?: string | null;
    /** xs: a row of the @ list (the size of AgentMark's xs). */
    size?: "xs" | "md" | "lg";
    class?: string;
    [key: string]: unknown;
  } = $props();
  const box = $derived(
    size === "lg"
      ? "size-14 rounded-xl"
      : size === "xs"
        ? "size-5 rounded-md"
        : "size-10 rounded-lg",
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
  >{#if src && !failed.has(src.split("?")[0])}<img
      {src}
      alt=""
      data-webhook-picture
      class="size-full object-cover"
      onerror={() => failed.add(src.split("?")[0])}
    />{:else}<Icon
      icon="zap"
      size={size === "lg" ? 28 : size === "xs" ? 12 : 20}
    />{/if}</span
>
