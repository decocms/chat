<script lang="ts">
  import Notice from "./Notice.svelte";
  import { onDestroy } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  /**
   * "Instale o app", a notice of the user center on desktop (Gimenes #5843):
   * it shows while none of your computers runs the deco.chat menu bar app
   * (`installed` false; null = not known yet, no row). On macOS and Linux,
   * Copiar copies the one line that installs it (setup.sh). Then the button
   * reads Copiado and the row says where to paste it, short enough to show in
   * full (Gimenes #5920). On Windows, Baixar opens the releases, where the .msi
   * is. × hides it on this browser for 14 days. The row goes away by itself
   * when the app's runner checks in (the next read of /api/me/app).
   * macOS (Dec 2026): the app is the desktop client (decocms/chat-desktop) and
   * the menu bar app in one, so the row says so in one line, and next to
   * Copiar a download icon gets the newest .dmg (Apple Silicon) for people
   * who won't open a terminal.
   */
  let {
    installed,
    lang,
    origin = location.origin,
  }: {
    installed: boolean | null;
    lang: "pt" | "en";
    origin?: string;
  } = $props();
  const KEY = "vb.appOffer.hidden",
    HIDE = 14 * 864e5;
  const RELEASES = "https://github.com/decocms/chat/releases";
  /** The newest release's .dmg (release-tray.yml names it; GitHub's "Latest" is a tray-v release). */
  const DMG = `${RELEASES}/latest/download/deco.chat-macos-aarch64.dmg`;
  const en = $derived(lang === "en");
  const windows = /^win|windows/i.test(
    navigator.platform || navigator.userAgent,
  );
  const mac =
    !windows && /mac/i.test(navigator.platform || navigator.userAgent);
  const command = $derived(`curl -fsSL ${origin}/setup.sh | sh`);
  function hiddenAt() {
    try {
      return Number(localStorage.getItem(KEY)) || 0;
    } catch {
      return 0;
    }
  }
  let hidden = $state(Date.now() - hiddenAt() < HIDE),
    copied = $state<"" | "ok" | "failed">("");
  let active = true;
  onDestroy(() => {
    active = false;
  });
  function hide() {
    hidden = true;
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      if (active) copied = "ok";
    } catch {
      if (active) copied = "failed";
    }
  }
  const line = $derived(
    copied === "ok"
      ? en
        ? "Paste it in Terminal"
        : "Cole no Terminal"
      : copied === "failed"
        ? command
        : mac
          ? en
            ? "Your rooms in an app, your agents always on"
            : "Suas salas num app, seus agents sempre ligados"
          : en
            ? "Claude always on"
            : "Seu Claude ligado",
  );
</script>

<Notice show={installed === false && !hidden}
  ><div
    data-app-offer
    role="region"
    aria-label={en ? "Install the app" : "Instale o app"}
    class="group flex min-h-12 min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 font-sans text-foreground hover:bg-sidebar-accent"
  >
    <span
      aria-hidden="true"
      class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-muted-foreground"
      ><Icon icon="app-laptop" size={16} /></span
    ><span class="grid min-w-0 flex-1"
      ><span class="truncate text-sm font-medium"
        >{en ? "Install the app" : "Instale o app"}</span
      ><span
        class={[
          "truncate text-xs text-muted-foreground",
          copied === "failed" && "select-all font-mono",
        ]}
        title={line}>{line}</span
      ></span
    ><!-- After Copiar the × steps aside, so "Cole no Terminal" shows in full. -->{#if copied !== "ok"}<IconButton
        label={en ? "Not now" : "Agora não"}
        size="icon-xs"
        class="hidden group-hover:inline-flex group-focus-within:inline-flex [@media(hover:none)]:inline-flex"
        onclick={(event) => {
          if (event.currentTarget.isConnected) hide();
        }}><Icon icon="x" /></IconButton
      >{/if}{#if mac && copied !== "ok"}<IconButton
        label={en ? "Download for Mac (.dmg)" : "Baixar para Mac (.dmg)"}
        size="icon-xs"
        href={DMG}
        rel="noopener noreferrer"><Icon icon="download-01" /></IconButton
      >{/if}{#if windows}<Button
        size="xs"
        href={RELEASES}
        target="_blank"
        rel="noopener noreferrer">{en ? "Download" : "Baixar"}</Button
      >{:else}<Button
        size="xs"
        onclick={(event) => {
          if (event.currentTarget.isConnected) void copy();
        }}
        >{copied === "ok"
          ? en
            ? "Copied"
            : "Copiado"
          : en
            ? "Copy"
            : "Copiar"}</Button
      >{/if}
  </div></Notice
>
