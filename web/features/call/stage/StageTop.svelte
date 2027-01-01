<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { Translate } from "../../../lib/translate";
  import type { FullScreen } from "./fullScreen.svelte";
  import type { RecordingMark as Mark } from "./recording.svelte";
  import RecordingMark from "./RecordingMark.svelte";

  /** The stage's top bar: recording, where the call is, how many are in it, full screen. */
  const props: {
    title: string;
    count: number;
    mark: Mark;
    fill?: boolean;
    full: FullScreen;
    t: Translate;
    /** A DM's call: record it? */
    onanswer: (yes: boolean) => void;
    onclose?: () => void;
  } = $props();
  const close = () => props.onclose?.();
</script>

<div
  data-call-top
  class={[
    "flex shrink-0 items-center gap-2 px-3 text-xs text-call-muted-foreground",
    props.fill ? "h-12" : "h-9",
  ]}
>
  <RecordingMark mark={props.mark} t={props.t} onanswer={props.onanswer} />
  <span class="min-w-0 truncate font-medium text-call-foreground"
    >{props.title}</span
  >
  <span data-call-count class="flex shrink-0 items-center gap-1"
    ><Icon icon="users-01" size={14} />{props.count}</span
  >
  {#if props.full.can}<IconButton
      label={props.full.on
        ? props.t("Sair da tela cheia")
        : props.t("Tela cheia")}
      tooltipSide="bottom"
      class="ml-auto size-8 rounded-full text-call-muted-foreground hover:bg-call-button hover:text-call-foreground"
      onclick={props.full.toggle}
      ><Icon
        icon={props.full.on ? "minimize-01" : "expand-01"}
        size={16}
      /></IconButton
    >{/if}
  {#if props.onclose && !props.full.on}<IconButton
      data-call-close
      label={props.t("Voltar pro chat (a call continua)")}
      tooltipSide="bottom"
      class={cn(
        !props.full.can && "ml-auto",
        "size-8 rounded-full text-call-muted-foreground hover:bg-call-button hover:text-call-foreground",
      )}
      onclick={close}><Icon icon="x" size={16} /></IconButton
    >{/if}
</div>
