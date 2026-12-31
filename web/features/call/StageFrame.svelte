<script lang="ts">
  import ComposerSlot from "../composer/ComposerSlot.svelte";
  import CallLimit from "./CallLimit.svelte";
  import type { Stage } from "./stage.svelte";
  import StageAlone from "./StageAlone.svelte";
  import StageControls from "./StageControls.svelte";
  import StagePeople from "./StagePeople.svelte";
  import StageTop from "./StageTop.svelte";

  /** The stage: a top bar, the people or the shared screen, and the controls. */
  let { stage }: { stage: Stage } = $props();
  const given = $derived(stage.props);
</script>

<!-- Desktop: the stage sits a little inside its column, apart from the chat. -->
<div
  {@attach stage.frame}
  data-call-full={stage.full || undefined}
  class={stage.full
    ? "h-full min-h-0 bg-call-stage"
    : given.fill
      ? "h-full min-h-0 md:p-2"
      : ""}
>
  <section
    data-call-stage
    aria-label={given.t("Call da sala")}
    class={[
      "flex min-h-0 flex-col bg-call-stage font-sans text-sm text-call-foreground",
      stage.full ? "h-full" : given.fill ? "h-full md:rounded-xl" : "",
    ]}
  >
    <StageTop {stage} />
    <StagePeople {stage} />
    {#if stage.live && stage.view.others === 0}<StageAlone {stage} />{/if}
    {#if stage.view.limit}<CallLimit {stage} />{/if}
    <!-- No composer beside the stage (its full screen, the chat hidden): the slot is here, over the controls. -->
    <div class="relative">
      <ComposerSlot
        t={given.t}
        place="stage"
        active={stage.full || !!given.chatHidden}
        class="absolute bottom-2 z-10"
      />
    </div>
    <StageControls {stage} />
  </section>
</div>
