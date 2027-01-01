<script lang="ts" module>
  export const layouts = {
    overview: "padded",
    thinking: "padded",
    "shimmer-placement": "padded",
    generating: "padded",
    streaming: "padded",
  };
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import GridLoader from "../../../lib/studio/GridLoader.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Matrix from "../Matrix.svelte";
  import { SHIMMER } from "../parts/loading";
  import LoadingCues from "../parts/LoadingCues.svelte";
  import StreamedText from "../parts/StreamedText.svelte";

  let { story }: { story: string } = $props();

  const REPLY =
    "I checked the three product pages and found 12 images without alt text. I drafted descriptions for each one and opened a task to review them.";

  let run = $state(0);
  const replay = () => {
    run += 1;
  };
</script>

<!-- Studio's root line height, which this page does not inherit. -->
<div class="leading-[1.5]">
  {#if story === "overview"}
    <LoadingCues />
  {:else if story === "thinking"}
    <div class="flex w-[30rem] items-center gap-2 py-2.5">
      <Icon
        icon="stars-01"
        class="size-4 shrink-0 animate-pulse text-muted-foreground motion-reduce:animate-none"
      />
      <span class={[SHIMMER, "shrink-0 text-sm"]}>Analyzing...</span>
      <span class="min-w-0 flex-1 truncate">
        <span
          class="rounded-[3px] bg-muted/50 px-1 py-px text-xs leading-none text-muted-foreground/60"
        >
          <span class={SHIMMER}>Working out how to respond</span>
        </span>
      </span>
      <span class="text-xs text-muted-foreground/50 tabular-nums">0:04</span>
    </div>
  {:else if story === "shimmer-placement"}
    <Matrix
      columns={["On the text", "On the row (don't)"]}
      rows={["Tool call"] as const}
    >
      {#snippet cell(_row, index)}
        {#if index === 0}
          <span class="flex items-center gap-2 text-sm">
            <span class={SHIMMER}>Searching</span>
            <span
              class="rounded-[3px] bg-muted/50 px-1 text-xs text-muted-foreground"
            >
              <span class={SHIMMER}>product pages</span>
            </span>
          </span>
        {:else}
          <span class={[SHIMMER, "flex items-center gap-2 text-sm"]}>
            <span>Searching</span>
            <span
              class="rounded-[3px] bg-muted/50 px-1 text-xs text-muted-foreground"
            >
              product pages
            </span>
          </span>
        {/if}
      {/snippet}
    </Matrix>
  {:else if story === "generating"}
    <div
      class="flex items-center gap-2.5 text-xs text-muted-foreground/40 select-none"
    >
      <GridLoader />
      <span class="tabular-nums">0:12</span>
    </div>
  {:else if story === "streaming"}
    <div class="flex w-[30rem] flex-col items-start gap-3">
      {#key run}
        <p class="text-sm leading-relaxed text-pretty">
          <StreamedText text={REPLY} />
        </p>
      {/key}
      <Button size="sm" variant="outline" onclick={replay}>
        <Icon icon="refresh-cw-01" /> Replay
      </Button>
    </div>
  {/if}
</div>
