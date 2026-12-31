<script lang="ts">
  import CallBar from "./CallBar.svelte";
  import CameraDialog from "./CameraDialog.svelte";
  import { createStage } from "./stage.svelte";
  import StageFrame from "./StageFrame.svelte";
  import type { CallStageProps } from "./types";
  /** The room's call. In the call: the stage (a top bar, the people or the shared screen, a bar of round
   * controls at its foot). Out of it while a call is on: one line with who is there and the way in (phones; the
   * desktop has the top bar's call button). */
  let {
    cameraOpen = $bindable(false),
    staged = true,
    ...props
  }: CallStageProps = $props();
  const callState = $derived(props.call.state);
  const view = $derived($callState);
  const stage = createStage(
    () => props,
    () => view,
    () => {
      cameraOpen = true;
    },
  );
  const startCamera = (stream: MediaStream, stop: () => void) =>
    void props.call.startCamera(stream, stop);
</script>

<svelte:document onfullscreenchange={stage.onfullscreenchange} />
{#if view.phase !== "idle" && staged}<StageFrame
    {stage}
  />{:else if stage.people.length && view.phase === "idle"}<CallBar
    {stage}
  />{/if}
<CameraDialog
  bind:open={cameraOpen}
  onconfirm={startCamera}
  onproblem={stage.problem}
  t={props.t}
/>
