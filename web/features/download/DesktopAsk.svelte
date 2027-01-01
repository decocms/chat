<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import {
    acceptDesktop,
    asksForDesktop,
    browserPrefs,
    declineDesktop,
    desktopHref,
  } from "./desktopLink";
  /**
   * "Abrir links de sala no app?" at the top of a room on the web (Pamela, deco.chat thread 93ce4320, approved mock):
   * people start in the desktop app and end up on the web, and nobody found the switch in Settings → This device.
   * Shows once, on a computer that runs the app (macOS, Windows), when the account uses the desktop app (`desktop`,
   * GET /api/me/app) and the switch is off (asksForDesktop). Sim turns the switch on and opens this room in the app
   * at once; the row then says "Abrindo no app…" with the download page for a computer without the app, and goes
   * away after 15 s. Agora não: again in 30 days, never after the second.
   */
  let {
    desktop,
    lang,
    href = () => location.href,
    go = (url: string) => {
      location.href = url;
    },
  }: {
    desktop: boolean | null;
    lang: "pt" | "en";
    /** The page's address (tests and screens pass their own). */
    href?: () => string;
    /** Hands the room to the app (`decochat://`). */
    go?: (url: string) => void;
  } = $props();
  const en = () => lang === "en";
  let step = $state<"ask" | "opening" | "done">("ask");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopTimer = () => clearTimeout(timer);
  $effect(() => stopTimer);
  const wanted = () =>
    asksForDesktop(browserPrefs(), {
      desktop,
      userAgent: navigator.userAgent,
      touchPoints: navigator.maxTouchPoints,
    });
  // Read again only when `desktop` changes: the answer itself writes what it reads.
  const asks = $derived(wanted());
  function yes() {
    acceptDesktop(browserPrefs());
    step = "opening";
    timer = setTimeout(() => (step = "done"), 15_000);
    const url = desktopHref(href());
    if (url) go(url);
  }
  function close() {
    stopTimer();
    step = "done";
  }
  function no() {
    declineDesktop(browserPrefs());
    step = "done";
  }
</script>

{#if step === "opening" || (step === "ask" && asks)}<div
    data-desktop-ask={step}
    role={step === "opening" ? "status" : "region"}
    aria-label={en()
      ? "Open room links in the app?"
      : "Abrir links de sala no app?"}
    class="mx-4 mt-3 flex items-center gap-3 rounded-surface border border-border bg-card p-3 font-sans text-foreground shadow-edge"
  >
    <span
      aria-hidden="true"
      class={[
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted",
        step === "opening" ? "text-success" : "text-muted-foreground",
      ]}><Icon icon={step === "opening" ? "check" : "app-laptop"} /></span
    >
    <div class="min-w-0 flex-1">
      {#if step === "opening"}<p class="m-0 text-sm font-medium">
          {en() ? "Opening in the app…" : "Abrindo no app…"}
        </p>
        <p class="m-0 text-xs text-muted-foreground">
          {en()
            ? "The next links open there too. Didn't open?"
            : "Os próximos links também abrem lá. Não abriu?"}
          <a
            href="/download"
            target="_blank"
            class="text-foreground underline underline-offset-2"
            >{en() ? "Download the app" : "Baixar o app"}</a
          >
        </p>{:else}<p class="m-0 text-sm font-medium">
          {en() ? "Open room links in the app?" : "Abrir links de sala no app?"}
        </p>
        <p class="m-0 text-xs text-muted-foreground">
          {en()
            ? "Room links opened in this browser go straight to the deco.chat app."
            : "Links de sala abertos neste navegador vão direto pro app do deco.chat."}
        </p>{/if}
    </div>
    {#if step === "opening"}<IconButton
        label={en() ? "Close" : "Fechar"}
        size="icon-sm"
        onclick={close}><Icon icon="x" /></IconButton
      >{:else}<Button variant="ghost" size="sm" onclick={no}
        >{en() ? "Not now" : "Agora não"}</Button
      ><Button size="sm" onclick={yes}>{en() ? "Yes" : "Sim"}</Button>{/if}
  </div>{/if}
