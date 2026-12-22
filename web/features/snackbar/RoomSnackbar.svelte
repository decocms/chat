<script lang="ts">
  import { onDestroy } from "svelte";
  import Snackbar from "../../lib/components/Snackbar.svelte";
  import {
    listenRealtime,
    realtimeOpened,
    realtimeState,
    reconnectRealtime,
  } from "../home/realtimeState";
  import { connectionDown, createConnectionNotice } from "./connection";
  import { snackIcon, snackText } from "./model";
  import { snackbar } from "./store";
  /**
   * The room's snackbar (features/snackbar/model.ts): centered over the chat, 16 px above the composer. It shows the
   * app's one snackbar, and drives the connection's line from the realtime socket and the browser's online state.
   */
  let {
    t,
    class: className = "",
  }: { t: (text: string) => string; class?: string } = $props();
  const shown = snackbar.state;
  const notice = createConnectionNotice({
    snackbar,
    reconnect: reconnectRealtime,
  });
  const online = () =>
    typeof navigator === "undefined" || navigator.onLine !== false;
  const check = () =>
    notice.update(connectionDown(realtimeState(), realtimeOpened(), online()));
  check();
  const stopRealtime = listenRealtime(check);
  $effect(() => {
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  });
  onDestroy(() => {
    stopRealtime();
    notice.dispose();
  });
</script>

{#if $shown}{#key $shown.id}{@const id = $shown.id}<Snackbar
      data-room-snackbar={$shown.kind}
      text={t(snackText($shown))}
      icon={snackIcon($shown.kind)}
      actionLabel={$shown.retry
        ? t($shown.actionLabel ?? "Tentar de novo")
        : undefined}
      onaction={$shown.retry ? () => snackbar.retry() : undefined}
      closeLabel={t("Fechar")}
      onclose={() => snackbar.dismiss({ id })}
      class={className}
    />{/key}{/if}
