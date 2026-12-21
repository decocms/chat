<script lang="ts">
  import Notice from "./Notice.svelte";
  import { onDestroy } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { browserAppOffer } from "../download/platform";
  /**
   * "Instale o app", a notice of the user center on desktop (Gimenes #5843):
   * it shows while none of your computers runs the deco.chat menu bar app
   * (`installed` false; null = not known yet, no row). On macOS and Linux,
   * Copiar copies the one line that installs it (setup.sh). Then the button
   * reads Copiado and the row says where to paste it, short enough to show in
   * full (Gimenes #5920). On Windows, Baixar opens the download page
   * (/download). × hides it on this browser for 14 days. The row goes away by itself
   * when the app's runner checks in (the next read of /api/me/app).
   * macOS (Dec 2026): the app is the desktop client (decocms/chat-desktop) and
   * the menu bar app in one, so the row says so. The title and the line open
   * /download, which picks the file for this computer (and also has the
   * Terminal line), for people who won't open a terminal. The row has one
   * button (Copiar, or Baixar on Windows) and the × shows in the icon's place,
   * so the words are never cut at the sidebar's width: they wrap.
   * Only on a computer (appOfferFor): a phone or a tablet never gets the
   * desktop app's row, even in the desktop layout (an iPad says "Macintosh");
   * Android has its own Play offer (InstallCard), iPhone and iPad nothing
   * (Pamela, deco.chat thread bb0e1b19, 2026-12-21).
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
  /** The download page (web/features/download): the right file for this computer, and the first-open steps. */
  const DOWNLOAD = "/download";
  const en = $derived(lang === "en");
  const computer = browserAppOffer() === "computer";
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

<Notice show={computer && installed === false && !hidden}
  ><div
    data-app-offer
    role="region"
    aria-label={en ? "Install the app" : "Instale o app"}
    class="group flex min-h-12 min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 font-sans text-foreground hover:bg-sidebar-accent"
  >
    <!-- On hover the × takes the icon's place, so the words keep their width and the row keeps its height. --><span
      class="flex size-7 shrink-0 items-center justify-center"
      ><span
        aria-hidden="true"
        class="flex size-7 items-center justify-center rounded-lg bg-sidebar-accent text-muted-foreground group-hover:hidden group-focus-within:hidden [@media(hover:none)]:hidden"
        ><Icon icon="app-laptop" size={16} /></span
      ><IconButton
        label={en ? "Not now" : "Agora não"}
        size="icon-xs"
        class="hidden group-hover:inline-flex group-focus-within:inline-flex [@media(hover:none)]:inline-flex"
        onclick={(event) => {
          if (event.currentTarget.isConnected) hide();
        }}><Icon icon="x" /></IconButton
      ></span
    ><!-- The failed line is the command to select by hand, so the words stop being a link. --><a
      href={copied === "failed" ? undefined : DOWNLOAD}
      target="_blank"
      class="grid min-w-0 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      ><span class="text-sm font-medium break-words"
        >{en ? "Install the app" : "Instale o app"}</span
      ><span
        class={[
          "text-xs text-muted-foreground",
          copied === "failed"
            ? "select-all break-all font-mono"
            : "break-words",
        ]}>{line}</span
      ></a
    >{#if windows}<Button size="xs" href={DOWNLOAD} target="_blank"
        >{en ? "Download" : "Baixar"}</Button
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
