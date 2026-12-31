<script lang="ts">
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuCheckboxItem from "../../lib/studio/DropdownMenuCheckboxItem.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import CallDevices from "./CallDevices.svelte";
  import CallSound from "./CallSound.svelte";
  import { stageControl } from "./look";
  import type { Stage } from "./stage.svelte";

  /** "Mais opções": the devices, how my voice is cleaned, the camera's dialog and the room's live transcript. */
  let { stage }: { stage: Stage } = $props();
  const given = $derived(stage.props);
  const readDevices = (open: boolean) => {
    if (open) void given.call.refreshDevices();
  };
  // New settings: the camera starts again from the dialog.
  const cameraSettings = () => {
    if (stage.view.camera) given.call.stopCamera();
    stage.openCamera();
  };
  const transcribe = (on: boolean) =>
    void given.send({ t: "call.transcript", on });
</script>

<DropdownMenu onOpenChange={readDevices}>
  <DropdownMenuTrigger disabled={!stage.live}>
    {#snippet child({ props: trigger })}<IconButton
        {...trigger}
        data-call-more
        label={given.t("Mais opções")}
        class={cn(stageControl, "bg-call-button hover:bg-call-button-hover")}
        ><Icon icon="dots-horizontal" /></IconButton
      >{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    side="top"
    align="center"
    class="w-72 max-w-[calc(100vw-2rem)] font-sans"
  >
    <CallDevices {stage} />
    <DropdownMenuLabel class="text-xs text-muted-foreground"
      >{given.t("Tratamento do áudio")}</DropdownMenuLabel
    >
    <CallSound {stage} />
    <DropdownMenuItem data-call-camera-settings onSelect={cameraSettings}
      ><Icon icon="video-recorder" />{given.t(
        "Câmera e desfoque",
      )}</DropdownMenuItem
    >
    <!-- The lines of what each person says, in the call's thread: on or off for the whole room. -->
    {#if given.room.callRecorded}<DropdownMenuSeparator />
      <DropdownMenuCheckboxItem
        data-call-transcript
        checked={!given.room.transcriptOff}
        onCheckedChange={transcribe}
        >{given.t("Transcrição ao vivo nesta sala")}</DropdownMenuCheckboxItem
      >{/if}
  </DropdownMenuContent>
</DropdownMenu>
