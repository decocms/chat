<script lang="ts">
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { backShortcut, forwardShortcut } from "../app-navigation/shortcut";

  /** ← → of the history in a computer's top bar: the browser's Back and Forward, where a window has no bar of its own
   *  (the installed app). They only call history.back() and history.forward(): the router pushes every place. */
  let {
    t,
    class: className = "",
  }: { t: (text: string) => string; class?: string } = $props();

  // The Navigation API says if there is a page to go to. Without it, both stay on: a press with nothing there does
  // nothing.
  const nav = typeof navigation === "undefined" ? null : navigation;
  let canBack = $state(nav?.canGoBack ?? true),
    canForward = $state(nav?.canGoForward ?? true);
  $effect(() => {
    if (!nav) return;
    const sync = () => {
      canBack = nav.canGoBack;
      canForward = nav.canGoForward;
    };
    sync();
    nav.addEventListener("currententrychange", sync);
    return () => nav.removeEventListener("currententrychange", sync);
  });
  const goBack = () => history.back();
  const goForward = () => history.forward();
</script>

<div data-history-buttons class={["flex shrink-0 items-center", className]}>
  <IconButton
    label={`${t("Voltar")} (${backShortcut})`}
    tooltipSide="bottom"
    size="icon"
    data-history-back
    class="text-muted-foreground"
    disabled={!canBack}
    onclick={goBack}><Icon icon="arrow-left" size={18} /></IconButton
  >
  <IconButton
    label={`${t("Avançar")} (${forwardShortcut})`}
    tooltipSide="bottom"
    size="icon"
    data-history-forward
    class="text-muted-foreground"
    disabled={!canForward}
    onclick={goForward}><Icon icon="arrow-right" size={18} /></IconButton
  >
</div>
