<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { CallStageProps } from "../CallStage.svelte";
  import type { CallView } from "../session";
  import CallMore from "../settings/CallMore.svelte";
  import { stageControl } from "./look";

  /** The controls, like a video app's: microphone and camera, then screen, chat and more, then leave. A white button:
   *  the camera or the screen goes out. */
  const props: CallStageProps & {
    view: CallView;
    /** I am in the call, not on my way in. */
    live: boolean;
    /** Opens the camera's dialog. */
    oncamera: () => void;
  } = $props();
  const view = $derived(props.view);
  const t = $derived(props.t);
  const mute = () => props.call.toggleMute();
  const camera = () => {
    if (view.camera) props.call.stopCamera();
    else props.oncamera();
  };
  const share = () => {
    if (view.sharing) void props.call.stopShare();
    else void props.call.share();
  };
  const chat = () => props.onchat?.();
  const leave = () => void props.call.leave();
</script>

<div
  data-call-controls
  class={[
    "flex shrink-0 items-center justify-center gap-2 px-3 md:gap-3",
    props.fill ? "py-3" : "py-2",
  ]}
>
  <div class="flex items-center gap-1 rounded-full bg-call-chip p-1">
    <IconButton
      data-call-mic
      label={view.muted ? t("Ativar o microfone") : t("Silenciar o microfone")}
      aria-pressed={!view.muted}
      disabled={!props.live}
      class={cn(
        stageControl,
        view.muted
          ? "bg-destructive hover:bg-destructive"
          : "bg-call-button hover:bg-call-button-hover",
      )}
      onclick={mute}
      ><Icon
        icon={view.muted ? "microphone-off-01" : "microphone-01"}
      /></IconButton
    >
    <IconButton
      data-call-camera
      label={view.camera ? t("Desligar a câmera") : t("Ligar a câmera")}
      aria-pressed={view.camera}
      disabled={!props.live}
      class={cn(
        stageControl,
        view.camera
          ? "bg-call-foreground text-call-chip hover:bg-call-foreground hover:text-call-chip"
          : "bg-call-button hover:bg-call-button-hover",
      )}
      onclick={camera}
      ><Icon
        icon={view.camera ? "video-recorder" : "video-recorder-off"}
      /></IconButton
    >
  </div>
  <div class="flex items-center gap-1 rounded-full bg-call-chip p-1">
    <IconButton
      data-call-share
      label={view.sharing
        ? t("Parar de compartilhar a tela")
        : t("Compartilhar a tela")}
      aria-pressed={view.sharing}
      disabled={!props.live}
      class={cn(
        stageControl,
        view.sharing
          ? "bg-call-foreground text-call-chip hover:bg-call-foreground hover:text-call-chip"
          : "bg-call-button hover:bg-call-button-hover",
      )}
      onclick={share}><Icon icon="monitor-01" /></IconButton
    >
    {#if props.chatHidden !== undefined}<IconButton
        data-call-chat
        label={props.chatHidden ? t("Mostrar o chat") : t("Ocultar o chat")}
        aria-pressed={!props.chatHidden}
        class={cn(stageControl, "bg-call-button hover:bg-call-button-hover")}
        onclick={chat}><Icon icon="message-circle-01" /></IconButton
      >{/if}
    <CallMore
      room={props.room}
      call={props.call}
      camera={view.camera}
      live={props.live}
      send={props.send}
      t={props.t}
      oncamera={props.oncamera}
    />
  </div>
  <IconButton
    data-call-leave
    label={t("Sair da call")}
    variant="destructive"
    class="ml-1 h-11 w-14 rounded-full text-destructive-foreground hover:bg-destructive [&_svg]:size-5"
    onclick={leave}><Icon icon="phone-hang-up" /></IconButton
  >
</div>
