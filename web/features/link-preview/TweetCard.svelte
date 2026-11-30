<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { TweetResult } from "../../../shared/schemas";
  import { loadTweet } from "./tweets";
  /**
   * The card of a post on X under a message that links to it (Viktor #7119): the author, the text and the media. A
   * video plays here, with the browser's own controls. Nothing shows until the post arrives, and nothing shows when X
   * has no visible post: the link in the message stays.
   */
  let {
    id,
    vb,
    load = loadTweet,
  }: {
    id: string;
    vb: ChatBridge;
    load?: (id: string) => Promise<TweetResult | null>;
  } = $props();
  let tweet = $state<TweetResult | null>(null);
  $effect(() => {
    const current = id;
    let live = true;
    tweet = null;
    void load(current).then((next) => {
      if (live) tweet = next;
    });
    return () => {
      live = false;
    };
  });
  const date = $derived(
    tweet?.ts
      ? new Date(tweet.ts).toLocaleDateString(vb.locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "",
  );
  const photos = $derived(tweet?.media.filter((m) => m.kind === "photo") ?? []);
  const clip = $derived(tweet?.media.find((m) => m.kind !== "photo"));
</script>

{#if tweet}<article
    data-tweet-card={tweet.id}
    class="mt-2 w-full max-w-md min-w-0 space-y-2 rounded-2xl bg-secondary-hover p-3"
  >
    <header class="flex min-w-0 items-center gap-2">
      {#if tweet.author.avatar}<img
          src={tweet.author.avatar}
          alt=""
          width="32"
          height="32"
          loading="lazy"
          referrerpolicy="no-referrer"
          class="size-8 shrink-0 rounded-full"
        />{/if}
      <span class="min-w-0 flex-1 leading-tight"
        ><b class="block truncate text-sm">{tweet.author.name}</b><span
          class="block truncate text-xs text-muted-foreground"
          >@{tweet.author.handle}{date ? ` · ${date}` : ""}</span
        ></span
      >
      <IconButton
        label={vb.t("Abrir no X")}
        href={tweet.url}
        target="_blank"
        rel="noopener noreferrer"
        class="text-muted-foreground hover:bg-input hover:text-foreground"
        ><Icon icon="link-external-01" size={16} /></IconButton
      >
    </header>
    {#if tweet.text}<p class="m-0 text-sm break-words whitespace-pre-wrap">
        {tweet.text}
      </p>{/if}
    {#if clip}<!-- X gives no caption file for the video. -->
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        data-tweet-video={clip.kind}
        src={clip.url}
        poster={clip.poster}
        width={clip.width}
        height={clip.height}
        playsinline
        preload="none"
        controls={clip.kind === "video"}
        autoplay={clip.kind === "gif"}
        loop={clip.kind === "gif"}
        muted={clip.kind === "gif"}
        class="block h-auto max-h-96 w-full rounded-xl bg-muted object-contain"
      ></video>
    {:else if photos.length}<div
        class={photos.length > 1 ? "grid grid-cols-2 gap-1" : undefined}
      >
        {#each photos as photo (photo.url)}<img
            data-tweet-photo
            src={photo.url}
            alt=""
            width={photo.width}
            height={photo.height}
            loading="lazy"
            referrerpolicy="no-referrer"
            class={[
              "block h-auto w-full rounded-xl bg-muted",
              photos.length > 1
                ? "aspect-square object-cover"
                : "max-h-96 object-contain",
            ]}
          />{/each}
      </div>{/if}
  </article>{/if}
