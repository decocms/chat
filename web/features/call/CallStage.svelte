<script lang="ts" module>
  import type { SendRoomCommand } from "../../../shared/commands";
  import type { Room } from "../../../shared/room";
  import type { Translate } from "../../lib/translate";
  import type { HoldMusic } from "./holdMusic";
  import type { CallSession } from "./session";

  export type CallStageProps = {
    room: Room;
    call: CallSession;
    send: SendRoomCommand;
    open(url: string): void;
    /** The version of a person's picture. */
    avatar(email: string): number | null | undefined;
    /** Where the call is: the thread's name, or the room's. */
    title?: string;
    /** Desktop: the stage takes all the height beside the chat. */
    fill?: boolean;
    /** Desktop: is the chat column beside the stage hidden? Missing = there is no column to hide (phones). */
    chatHidden?: boolean;
    onchat?(): void;
    /** Desktop: closes the stage, back to the room's chat; the call goes on. */
    onclose?(): void;
    /** In the call with the stage closed (the person reads the room): only the toasts and the camera's dialog. */
    staged?: boolean;
    /** The camera's dialog is open (the sidebar's call panel opens it too). */
    cameraOpen?: boolean;
    /** The hold music (tests and the gallery give their own; the app's is holdMusic()). */
    music?: HoldMusic;
    t: Translate;
  };
</script>

<script lang="ts">
  import CameraDialog from "./CameraDialog.svelte";
  import CallBar from "./stage/CallBar.svelte";
  import { createFullScreen } from "./stage/fullScreen.svelte";
  import { createMeetLink } from "./stage/meetLink.svelte";
  import { createStagePeople } from "./stage/people.svelte";
  import { createRecordingMark } from "./stage/recording.svelte";
  import StageFrame from "./stage/StageFrame.svelte";
  import { callProblem, createCallToasts } from "./stage/toasts.svelte";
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
  // They live with the call, not with the stage: closing it (`staged`) keeps the person on it, the link and the wait.
  const people = createStagePeople(
    () => props,
    () => view,
  );
  createCallToasts(
    () => props,
    () => view,
  );
  const recording = createRecordingMark(
    () => props.room,
    () => people.list,
    () => view,
  );
  const full = createFullScreen(
    () => !!props.fill,
    () => !!people.shown,
  );
  const meet = createMeetLink(() => props);
  const startCamera = (stream: MediaStream, stop: () => void) =>
    void props.call.startCamera(stream, stop);
  /** The camera's dialog opens over the page: out of full screen first, or it stays behind. */
  const openCamera = () => {
    full.leave();
    cameraOpen = true;
  };
  const join = () => void props.call.join();
</script>

<svelte:document onfullscreenchange={full.changed} />
{#if view.phase !== "idle" && staged}<StageFrame
    {...props}
    {view}
    {people}
    {full}
    {meet}
    mark={recording.mark}
    oncamera={openCamera}
  />{:else if people.list.length && view.phase === "idle"}<CallBar
    people={people.list}
    avatar={props.avatar}
    t={props.t}
    onjoin={join}
  />{/if}
<CameraDialog
  bind:open={cameraOpen}
  onconfirm={startCamera}
  onproblem={callProblem}
  t={props.t}
/>
