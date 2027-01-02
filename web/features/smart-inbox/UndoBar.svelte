<script lang="ts" module>
  import type { Receipt } from "./brief";

  /** What happened to the thread. */
  function happened(did: Receipt["did"]) {
    if (did === "done") return { icon: "check", text: "Concluída" } as const;
    if (did === "snoozed") return { icon: "clock", text: "Adiada" } as const;
    if (did === "kept") return { icon: "x", text: "Mantida aberta" } as const;
    return { icon: "bell-off-01", text: "Dispensada" } as const;
  }
</script>

<script lang="ts">
  /**
   * The 5 s "Desfazer" of chat's summary and its triage (deco.chat thread 1bc9d93e, mock v9): after Concluir, Adiar,
   * Dispensar or Manter aberta, a bar at the foot says what happened, with "Desfazer" (Z, or ⌘Z / Ctrl+Z, when you are
   * not typing). The action is on the server already; "Desfazer" sends its way back (brief.ts undoStep). Only the last
   * action: the next one takes its place. A way back that did not go stays with "Não deu para desfazer." and "Tentar de
   * novo". Over the triage (z-50) too. SmartBrief keeps the state and the keys; this only draws.
   */
  import { Portal } from "bits-ui";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import { KBD_CLASS } from "../app-navigation/shortcut";
  import { railNames } from "../app-navigation/railNames";

  let {
    did,
    title,
    state,
    wide,
    triage = false,
    t,
    onundo,
    onclose,
  }: {
    did: Receipt["did"];
    /** The thread it was done to. */
    title: string;
    state: "ready" | "sending" | "failed";
    wide: boolean;
    /** Over the triage's focus mode: on a computer, centred on its item, not on its thread column (28.75rem). */
    triage?: boolean;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onundo: () => void;
    onclose: () => void;
  } = $props();
</script>

<Portal>
  <div
    role={state === "failed" ? "alert" : "status"}
    aria-live="polite"
    data-brief-undo={state}
    class={cn(
      "fixed z-[60] flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 animate-in items-center gap-2 rounded-xl bg-muted py-1.5 pr-1.5 pl-3.5 font-sans text-sm text-foreground shadow-lg outline-1 outline-hairline fade-in-0 slide-in-from-bottom-1",
      wide ? "bottom-20" : "bottom-24",
      !wide || !triage
        ? "left-1/2"
        : railNames.current
          ? "left-[calc(50%-118px)]"
          : "left-[calc(50%-200px)]",
    )}
  >
    {#if state === "failed"}<Icon
        icon="alert-circle"
        size={16}
        class="shrink-0 text-destructive-text"
      /><span class="min-w-0 truncate">{t("Não deu para desfazer.")}</span
      ><Button variant="ghost" size="sm" data-brief-undo-retry onclick={onundo}
        >{t("Tentar de novo")}</Button
      ><IconButton
        label={t("Fechar")}
        size="icon-sm"
        class="text-muted-foreground"
        onclick={onclose}><Icon icon="x" size={16} /></IconButton
      >{:else}<Icon
        icon={happened(did).icon}
        size={16}
        class="shrink-0 text-muted-foreground"
      /><span class="min-w-0 truncate"
        ><b class="font-medium">{t(happened(did).text)}</b><span
          class="text-muted-foreground max-md:hidden">{` · ${title}`}</span
        ></span
      ><Button
        variant="ghost"
        size="sm"
        data-brief-undo-button
        disabled={state === "sending"}
        onclick={onundo}
        ><Icon icon="reverse-left" size={14} />{t("Desfazer")}{#if wide}<kbd
            class={KBD_CLASS}>Z</kbd
          >{/if}</Button
      >{/if}
  </div>
</Portal>
