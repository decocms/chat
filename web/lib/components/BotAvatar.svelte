<script lang="ts" module>
  import { SvelteSet } from "svelte/reactivity";
  import type { AvatarSize } from "../studio/avatar";

  const BOX: Partial<Record<AvatarSize, [string, number]>> = {
    xs: ["size-5 rounded-md", 12],
    base: ["size-10 rounded-lg", 20],
    chat: ["size-14 rounded-xl", 28],
  };

  /** The bot picture URLs that answered an error (404: none set): their zap tile stays, one request per page. */
  const failed = new SvelteSet<string>();
  /** A picture's URL without its `?v=`. */
  const plain = (url: string) => url.split("?")[0];
  /** A bot's picture was set or changed: its URL (versioned or not) may be tried again, in the chat too (the chat's URL
   *  has no `?v=`, so a 404 from before the upload would hide it until a reload). */
  export const forgetPicture = (url: string) => failed.delete(plain(url));
</script>

<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import Icon from "../studio/Icon.svelte";
  import { cn } from "../studio/cn";

  /** A bot's face (Avatar): its own picture, else the zap tile. Its tile keeps the webhook dialog's own scale. */
  let {
    picture,
    size,
    class: className,
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "style" | "class" | "children"> & {
    picture: string | null | undefined;
    size: AvatarSize;
    class?: string;
  } = $props();

  const look = $derived(BOX[size] ?? BOX.base!);
  function miss() {
    if (picture) failed.add(plain(picture));
  }
</script>

<span
  data-hook-face
  aria-hidden="true"
  class={cn(
    "flex shrink-0 items-center justify-center overflow-hidden bg-primary text-primary-foreground",
    look[0],
    className,
  )}
  {...rest}
  >{#if picture && !failed.has(plain(picture))}<img
      src={picture}
      alt=""
      data-webhook-picture
      class="size-full object-cover"
      onerror={miss}
    />{:else}<Icon icon="zap" size={look[1]} />{/if}</span
>
