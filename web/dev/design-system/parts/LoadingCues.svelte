<script lang="ts">
  import GridLoader from "../../../lib/studio/GridLoader.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import Matrix from "../Matrix.svelte";
  import { SHIMMER } from "./loading";
  import StreamedText from "./StreamedText.svelte";

  /** Each cue for work in progress, and when to use it. */
  const CUES = [
    "shimmer",
    "GridLoader",
    "stream-word",
    "Spinner",
    "Skeleton",
    "revalidating-ring",
  ] as const;
  const WHEN = {
    shimmer: "Text for work in progress: thinking, a running tool",
    GridLoader: "The agent is generating a reply",
    "stream-word": "Streamed text as it arrives",
    Spinner: "A button or field waiting on a request",
    Skeleton: "Content that has never loaded",
    "revalidating-ring": "Cached content refreshing in the background",
  };
  const META = "text-[0.75rem] leading-4 tabular-nums text-muted-foreground";
</script>

<Matrix columns={["Cue", "When"]} rows={CUES}>
  {#snippet cell(cue, index)}
    {#if index === 1}
      <span class={META}>{WHEN[cue]}</span>
    {:else if cue === "shimmer"}
      <span class={["text-muted-foreground", SHIMMER, "text-sm"]}>
        Working out how to respond
      </span>
    {:else if cue === "GridLoader"}
      <GridLoader />
    {:else if cue === "stream-word"}
      <span class="text-sm">
        <StreamedText text="Each word fades in" step={2} />
      </span>
    {:else if cue === "Spinner"}
      <Spinner class="size-4" />
    {:else if cue === "Skeleton"}
      <Skeleton class="h-4 w-40" />
    {:else}
      <div
        class="animate-revalidating-ring rounded-xl border border-border px-3 py-2 text-sm motion-reduce:animate-none motion-reduce:border-ring"
      >
        Cached card
      </div>
    {/if}
  {/snippet}
</Matrix>
