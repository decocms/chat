<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import CallMore from "./CallMore.svelte";
  import { stageControl } from "./look";
  import type { Stage } from "./stage.svelte";

  /** The controls, like a video app's: microphone and camera, then screen, chat and more, then leave. A white button:
   *  the camera or the screen goes out. */
  let { stage }: { stage: Stage } = $props();
  const t = $derived(stage.props.t);
  const chatHidden = $derived(stage.props.chatHidden);
  const mute = () => stage.props.call.toggleMute();
  const camera = () => {
    if (stage.view.camera) stage.props.call.stopCamera();
    else stage.openCamera();
  };
  const share = () => {
    if (stage.view.sharing) void stage.props.call.stopShare();
    else void stage.props.call.share();
  };
  const chat = () => stage.props.onchat?.();
  const leave = () => void stage.props.call.leave();
</script>

<div
  data-call-controls
  class={[
    "flex shrink-0 items-center justify-center gap-2 px-3 md:gap-3",
    stage.props.fill ? "py-3" : "py-2",
  ]}
>
  <div class="flex items-center gap-1 rounded-full bg-call-chip p-1">
    <IconButton
      data-call-mic
      label={stage.view.muted
        ? t("Ativar o microfone")
        : t("Silenciar o microfone")}
      aria-pressed={!stage.view.muted}
      disabled={!stage.live}
      class={cn(
        stageControl,
        stage.view.muted
          ? "bg-destructive hover:bg-destructive"
          : "bg-call-button hover:bg-call-button-hover",
      )}
      onclick={mute}
      ><Icon
        icon={stage.view.muted ? "microphone-off-01" : "microphone-01"}
      /></IconButton
    >
    <IconButton
      data-call-camera
      label={stage.view.camera ? t("Desligar a câmera") : t("Ligar a câmera")}
      aria-pressed={stage.view.camera}
      disabled={!stage.live}
      class={cn(
        stageControl,
        stage.view.camera
          ? "bg-call-foreground text-call-chip hover:bg-call-foreground hover:text-call-chip"
          : "bg-call-button hover:bg-call-button-hover",
      )}
      onclick={camera}
      ><Icon
        icon={stage.view.camera ? "video-recorder" : "video-recorder-off"}
      /></IconButton
    >
  </div>
  <div class="flex items-center gap-1 rounded-full bg-call-chip p-1">
    <IconButton
      data-call-share
      label={stage.view.sharing
        ? t("Parar de compartilhar a tela")
        : t("Compartilhar a tela")}
      aria-pressed={stage.view.sharing}
      disabled={!stage.live}
      class={cn(
        stageControl,
        stage.view.sharing
          ? "bg-call-foreground text-call-chip hover:bg-call-foreground hover:text-call-chip"
          : "bg-call-button hover:bg-call-button-hover",
      )}
      onclick={share}><Icon icon="monitor-01" /></IconButton
    >
    {#if chatHidden !== undefined}<IconButton
        data-call-chat
        label={chatHidden ? t("Mostrar o chat") : t("Ocultar o chat")}
        aria-pressed={!chatHidden}
        class={cn(stageControl, "bg-call-button hover:bg-call-button-hover")}
        onclick={chat}><Icon icon="message-circle-01" /></IconButton
      >{/if}
    <CallMore {stage} />
  </div>
  <IconButton
    data-call-leave
    label={t("Sair da call")}
    variant="destructive"
    class="ml-1 h-11 w-14 rounded-full text-destructive-foreground hover:bg-destructive [&_svg]:size-5"
    onclick={leave}><Icon icon="phone-hang-up" /></IconButton
  >
</div>
