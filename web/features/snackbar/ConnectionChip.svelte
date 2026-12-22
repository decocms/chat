<script lang="ts">
  import Badge from "../../lib/studio/Badge.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { ConnectionPhase } from "./connection";
  /**
   * The connection's status chip (ds-aviso v4): a Badge `muted` (22 px, `card`, `shadow-edge`), centered 8 px above
   * the composer. `cloud-off` with "Reconectando…" (its icon pulses) or "Sem conexão · Tentar de novo"; `check` with
   * "Conectado". No ✕: it goes by itself. It enters in 150 ms (fade, 0.95 → 1, 8 px up: the DS's menu entrance);
   * with reduced motion, a 140 ms fade and no pulse. It leaves at once (the style policy has no exit transitions).
   */
  let {
    phase,
    t,
    onretry,
    class: className = "",
  }: {
    phase: Exclude<ConnectionPhase, "hidden">;
    t: (text: string) => string;
    onretry: () => void;
    class?: string;
  } = $props();
</script>

<div
  data-connection-chip={phase}
  role="status"
  class={cn(
    "-translate-x-1/2 animate-in duration-150 ease-[ease] [--tw-enter-opacity:0] [--tw-enter-scale:.95] [--tw-enter-translate-y:0.5rem] motion-reduce:duration-[140ms] motion-reduce:[--tw-enter-scale:1] motion-reduce:[--tw-enter-translate-y:0]",
    className,
  )}
>
  <Badge
    variant="muted"
    class="overflow-visible transition-[width] duration-150 ease-(--vb-ease-out-cubic)"
  >
    <Icon
      icon={phase === "back" ? "check" : "cloud-off"}
      size={12}
      class={phase === "reconnecting"
        ? "animate-pulse-brightness motion-reduce:animate-none"
        : ""}
    />
    <span
      >{phase === "back"
        ? t("Conectado")
        : phase === "offline"
          ? t("Sem conexão")
          : t("Reconectando…")}</span
    >{#if phase === "offline"}<span aria-hidden="true">·</span><button
        type="button"
        data-connection-retry
        class="relative cursor-pointer rounded-sm font-medium text-foreground after:absolute after:-inset-x-1 after:-inset-y-1 after:content-[''] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:after:-inset-y-[11px]"
        onclick={() => onretry()}>{t("Tentar de novo")}</button
      >{/if}
  </Badge>
</div>
