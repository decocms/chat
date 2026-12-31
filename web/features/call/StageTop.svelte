<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import RecordingMark from "./RecordingMark.svelte";
  import type { Stage } from "./stage.svelte";

  /** The stage's top bar: recording, where the call is, how many are in it, full screen. */
  let { stage }: { stage: Stage } = $props();
  const given = $derived(stage.props);
  const close = () => given.onclose?.();
</script>

<div
  data-call-top
  class={[
    "flex shrink-0 items-center gap-2 px-3 text-xs text-call-muted-foreground",
    given.fill ? "h-12" : "h-9",
  ]}
>
  <RecordingMark {stage} />
  <span class="min-w-0 truncate font-medium text-call-foreground"
    >{given.title || given.room.book.title}</span
  >
  <span data-call-count class="flex shrink-0 items-center gap-1"
    ><Icon icon="users-01" size={14} />{stage.people.length}</span
  >
  {#if stage.canFull}<IconButton
      label={stage.full ? given.t("Sair da tela cheia") : given.t("Tela cheia")}
      tooltipSide="bottom"
      class="ml-auto size-8 rounded-full text-call-muted-foreground hover:bg-call-button hover:text-call-foreground"
      onclick={stage.fullscreen}
      ><Icon
        icon={stage.full ? "minimize-01" : "expand-01"}
        size={16}
      /></IconButton
    >{/if}
  {#if given.onclose && !stage.full}<IconButton
      data-call-close
      label={given.t("Voltar pro chat (a call continua)")}
      tooltipSide="bottom"
      class={cn(
        !stage.canFull && "ml-auto",
        "size-8 rounded-full text-call-muted-foreground hover:bg-call-button hover:text-call-foreground",
      )}
      onclick={close}><Icon icon="x" size={16} /></IconButton
    >{/if}
</div>
