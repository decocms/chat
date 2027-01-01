<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { Copy } from "./model";
  import type { Tracking } from "./tracking.svelte";
  import { closedText, nudgeAgainText, nudgeText } from "./words";

  /**
   * "Lembrar pendentes" and "Encerrar", on the card and in "Ver todos". `pending`: who the reminder reaches ("Ver
   * todos" counts its rows, which change at once on "Dispensar"). When it was sent, the line saying so goes under the
   * buttons (basis-full, order-last), so "Encerrar" keeps its line. On a narrow card (a phone) "Lembrar" goes to a
   * line of its own under "Ver todos" and "Encerrar".
   */
  let {
    tracking,
    closedAt,
    inPanel,
    pending,
    t,
    when,
  }: {
    tracking: Tracking;
    closedAt: number | null | undefined;
    inPanel: boolean;
    pending: number;
    t: Copy;
    when: (ts: number) => string;
  } = $props();
  const nudge = () => tracking.nudge(pending);
</script>

{#if closedAt}<span
    data-broadcast-closed
    class="flex items-center gap-1 px-1 text-xs text-muted-foreground"
    ><Icon icon="stop-square" size={14} />{closedText(when(closedAt), t)}</span
  >{:else}<Button
    variant={inPanel ? "default" : "ghost"}
    size={inPanel ? "sm" : "xs"}
    data-broadcast-nudge
    class={inPanel ? undefined : "@max-sm:order-1"}
    disabled={tracking.nudgeBusy || !!tracking.nextAt || !pending}
    aria-busy={tracking.nudgeBusy || undefined}
    onclick={nudge}><Icon icon="bell-01" />{nudgeText(pending, t)}</Button
  >{#if tracking.nextAt}<span
      data-broadcast-nudge-next
      class={[
        "order-last basis-full text-xs text-muted-foreground",
        !inPanel && "px-2 pb-0.5",
      ]}>{nudgeAgainText(tracking.sent, when(tracking.nextAt), t)}</span
    >{/if}<span class="flex-1"></span><Button
    variant="ghost"
    size={inPanel ? "sm" : "xs"}
    data-broadcast-close
    onclick={tracking.askClose}
    ><Icon icon="stop-square" />{t("Encerrar")}</Button
  >{/if}
