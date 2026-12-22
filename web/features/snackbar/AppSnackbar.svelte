<script lang="ts">
  import Snackbar from "../../lib/components/Snackbar.svelte";
  import { snackIcon, snackText } from "./model";
  import { snackbar, snackbarHosts } from "./store";
  /**
   * The app's snackbar outside a room (the home, the Inbox, the rail's menus): at the foot of the screen, centered.
   * In a room, RoomSnackbar draws it over the composer instead, so there is one at a time.
   */
  let { t }: { t: (text: string) => string } = $props();
  const shown = snackbar.state;
</script>

{#if $snackbarHosts === 0 && $shown}{#key $shown.id}{@const id =
      $shown.id}<Snackbar
      data-room-snackbar={$shown.kind}
      text={t(snackText($shown))}
      icon={snackIcon($shown.kind)}
      actionLabel={$shown.retry
        ? t($shown.actionLabel ?? "Tentar de novo")
        : undefined}
      onaction={$shown.retry ? () => snackbar.retry() : undefined}
      closeLabel={t("Fechar")}
      onclose={() => snackbar.dismiss({ id })}
      class="pointer-events-auto fixed bottom-4 left-1/2 z-50 -translate-x-1/2"
    />{/key}{/if}
