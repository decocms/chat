<script lang="ts">
  import type { Stage } from "./stage.svelte";
  import StageGrid from "./StageGrid.svelte";
  import StagePerson from "./StagePerson.svelte";
  import StageStrip from "./StageStrip.svelte";
  import { stream } from "./stream";
  import { screenText } from "./words";

  /** The stage's middle: a shared screen, one person, or everyone in a grid. */
  let { stage }: { stage: Stage } = $props();
  const t = $derived(stage.props.t);
</script>

<div
  class={[
    "relative flex min-h-0 flex-col gap-2 px-3",
    // Phones: the stage sits in the room's attention slot (30% of its height, RoomLayoutFrame), so the
    // people get what the top bar and the controls leave of it.
    stage.props.fill ? "flex-1" : "h-[calc(30cqh-7rem)] min-h-24",
  ]}
>
  {#if stage.shown}<!-- A shared screen takes the stage; the people go in a row under it. -->
    <div
      class="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-call-chip"
    >
      <!-- Muted: the screen has no sound of its own, the voices play apart. -->
      <video
        {@attach stage.screen}
        use:stream={stage.shown}
        autoplay
        playsinline
        muted
        aria-label={stage.isMe(stage.shownBy)
          ? t("Sua tela, como os outros veem")
          : screenText(stage.name(stage.shownBy), t)}
        class="size-full object-contain"
        ondblclick={stage.fullscreen}
      ></video>
    </div>
    <StageStrip
      {stage}
      people={stage.people}
      data-call-people=""
    />{:else if stage.pinned}<StagePerson
      {stage}
      peer={stage.pinned}
    />{:else}<StageGrid {stage} />{/if}
</div>
