<script lang="ts">
  import type { CallPeer } from "../../../shared/room";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { Stage } from "./stage.svelte";

  /** Beside a person's name on their tile: microphone off, silenced for me, sharing the screen. */
  let { stage, peer }: { stage: Stage; peer: CallPeer } = $props();
  const t = $derived(stage.props.t);
</script>

{#if stage.isMuted(peer)}<span
    data-call-muted
    class="flex shrink-0 text-destructive-text"
    ><Icon icon="microphone-off-01" size={12} /><span class="sr-only"
      >{t("Microfone desligado")}</span
    ></span
  >{/if}{#if stage.isSilenced(peer.email)}<span
    data-call-silenced
    class="flex shrink-0 text-call-muted-foreground"
    ><Icon icon="volume-x" size={12} /><span class="sr-only"
      >{t("Silenciado pra você")}</span
    ></span
  >{/if}{#if stage.sharesScreen(peer)}<Icon icon="monitor-01" size={12} />{/if}
