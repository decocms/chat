<script lang="ts">
  import type { SendRoomCommand } from "../../../../shared/commands";
  import type { Room } from "../../../../shared/room";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuCheckboxItem from "../../../lib/studio/DropdownMenuCheckboxItem.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuLabel from "../../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { cn } from "../../../lib/studio/cn";
  import CallDevices from "./CallDevices.svelte";
  import CallSound from "./CallSound.svelte";
  import { stageControl } from "../stage/look";
  import type { Translate } from "../../../lib/translate";
  import type { CallSession } from "../session";

  /** "Mais opções": the devices, how my voice is cleaned, the camera's dialog and the room's live transcript. */
  let {
    room,
    call,
    camera,
    live,
    send,
    t,
    oncamera,
  }: {
    room: Room;
    call: CallSession;
    /** My camera is on. */
    camera: boolean;
    live: boolean;
    send: SendRoomCommand;
    t: Translate;
    /** Opens the camera's dialog. */
    oncamera: () => void;
  } = $props();
  const readDevices = (open: boolean) => {
    if (open) void call.refreshDevices();
  };
  // New settings: the camera starts again from the dialog.
  const cameraSettings = () => {
    if (camera) call.stopCamera();
    oncamera();
  };
  const transcribe = (on: boolean) => void send({ t: "call.transcript", on });
</script>

<DropdownMenu onOpenChange={readDevices}>
  <DropdownMenuTrigger disabled={!live}>
    {#snippet child({ props: trigger })}<IconButton
        {...trigger}
        data-call-more
        label={t("Mais opções")}
        class={cn(stageControl, "bg-call-button hover:bg-call-button-hover")}
        ><Icon icon="dots-horizontal" /></IconButton
      >{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    side="top"
    align="center"
    class="w-72 max-w-[calc(100vw-2rem)] font-sans"
  >
    <CallDevices {call} {t} />
    <DropdownMenuLabel class="text-xs text-muted-foreground"
      >{t("Tratamento do áudio")}</DropdownMenuLabel
    >
    <CallSound {call} {t} />
    <DropdownMenuItem data-call-camera-settings onSelect={cameraSettings}
      ><Icon icon="video-recorder" />{t("Câmera e desfoque")}</DropdownMenuItem
    >
    <!-- The lines of what each person says, in the call's thread: on or off for the whole room. -->
    {#if room.callRecorded}<DropdownMenuSeparator />
      <DropdownMenuCheckboxItem
        data-call-transcript
        checked={!room.transcriptOff}
        onCheckedChange={transcribe}
        >{t("Transcrição ao vivo nesta sala")}</DropdownMenuCheckboxItem
      >{/if}
  </DropdownMenuContent>
</DropdownMenu>
