<script lang="ts">
  import ComposerSlot from "../../composer/ComposerSlot.svelte";
  import type { CallStageProps } from "../CallStage.svelte";
  import type { CallView } from "../session";
  import CallLimit from "./CallLimit.svelte";
  import type { FullScreen } from "./fullScreen.svelte";
  import type { MeetLink } from "./meetLink.svelte";
  import type { StagePeople as People } from "./people.svelte";
  import type { RecordingMark } from "./recording.svelte";
  import StageAlone from "./StageAlone.svelte";
  import StageControls from "./StageControls.svelte";
  import StagePeople from "./StagePeople.svelte";
  import StageTop from "./StageTop.svelte";

  /** The stage: a top bar, the people or the shared screen, and the controls. */
  const props: CallStageProps & {
    view: CallView;
    people: People;
    full: FullScreen;
    meet: MeetLink;
    mark: RecordingMark;
    /** Opens the camera's dialog. */
    oncamera: () => void;
  } = $props();
  const live = $derived(props.view.phase === "in");
  const answer = (yes: boolean) => {
    props.send({ t: "call.consent", yes });
  };
</script>

<!-- Desktop: the stage sits a little inside its column, apart from the chat. -->
<div
  {@attach props.full.frame}
  data-call-full={props.full.on || undefined}
  class={props.full.on
    ? "h-full min-h-0 bg-call-stage"
    : props.fill
      ? "h-full min-h-0 md:p-2"
      : ""}
>
  <section
    data-call-stage
    aria-label={props.t("Call da sala")}
    class={[
      "flex min-h-0 flex-col bg-call-stage font-sans text-sm text-call-foreground",
      props.full.on ? "h-full" : props.fill ? "h-full md:rounded-xl" : "",
    ]}
  >
    <StageTop
      title={props.title || props.room.book.title}
      count={props.people.list.length}
      mark={props.mark}
      fill={props.fill}
      full={props.full}
      t={props.t}
      onanswer={answer}
      onclose={props.onclose}
    />
    <StagePeople
      people={props.people}
      full={props.full}
      call={props.call}
      avatar={props.avatar}
      {live}
      fill={props.fill}
      t={props.t}
    />
    {#if live && props.view.others === 0}<StageAlone
        music={props.music}
        compact={!props.fill}
        t={props.t}
      />{/if}
    {#if props.view.limit}<CallLimit
        meet={props.meet}
        call={props.call}
        open={props.open}
        t={props.t}
      />{/if}
    <!-- No composer beside the stage (its full screen, the chat hidden): the slot is here, over the controls. -->
    <div class="relative">
      <ComposerSlot
        t={props.t}
        place="stage"
        active={props.full.on || !!props.chatHidden}
        class="absolute bottom-2 z-10"
      />
    </div>
    <StageControls {...props} {live} />
  </section>
</div>
