<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import Snackbar from "../../lib/components/Snackbar.svelte";
  import {
    listenRealtime,
    realtimeOpened,
    realtimeState,
    reconnectRealtime,
  } from "../home/realtimeState";
  import { connectionDown, createConnectionStatus } from "./connection";
  import ConnectionChip from "./ConnectionChip.svelte";
  import { snackIcon, snackText } from "./model";
  import { attachSnackbarHost, snackbar } from "./store";
  /**
   * The room's warnings (ds-aviso v4), one at a time, centered over the chat:
   * - the app's one snackbar, 16 px above the composer (`class`);
   * - else the connection's status chip, 8 px above the composer (`chipClass`), driven by the realtime socket and the
   *   browser's online state. A snackbar takes the chip's place; when it goes, the chip comes back as it was.
   */
  let {
    t,
    class: className = "",
    chipClass = "",
  }: {
    t: (text: string) => string;
    class?: string;
    chipClass?: string;
  } = $props();
  const shown = snackbar.state;
  const connection = createConnectionStatus({ reconnect: reconnectRealtime });
  const phase = connection.state;
  const online = () =>
    typeof navigator === "undefined" || navigator.onLine !== false;
  const check = () =>
    connection.update(
      connectionDown(realtimeState(), realtimeOpened(), online()),
      !online(),
    );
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
  onMount(() => attachSnackbarHost());
  onDestroy(() => {
    stopRealtime();
    connection.dispose();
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
    />{/key}{:else if $phase !== "hidden"}<ConnectionChip
    phase={$phase}
    {t}
    onretry={() => connection.retry()}
    class={chipClass}
  />{/if}
