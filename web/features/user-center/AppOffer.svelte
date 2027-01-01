<script lang="ts" module>
  /** The download page (web/features/download): the right file for this computer, and the first-open steps. */
  const DOWNLOAD = "/download";
</script>

<script lang="ts">
  import Notice from "./Notice.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { browserAppOffer } from "../download/platform";
  import { hideOffer, offerCopy, offerHidden, offerSystem } from "./appOffer";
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
  const computer = browserAppOffer() === "computer";
  const system = offerSystem();
  const text = $derived(offerCopy(lang));
  const command = $derived(`curl -fsSL ${origin}/setup.sh | sh`);
  let hidden = $state(offerHidden()),
    copied = $state<"" | "ok" | "failed">("");
  const hide = (event: { currentTarget: Element }) => {
    if (!event.currentTarget.isConnected) return;
    hidden = true;
    hideOffer();
  };
  async function copy(event: { currentTarget: Element }) {
    if (!event.currentTarget.isConnected) return;
    try {
      await navigator.clipboard.writeText(command);
      copied = "ok";
    } catch {
      copied = "failed";
    }
  }
  /** Under the title: where to paste the line, the line itself when it was not copied, or what the app is for. */
  const hint = () => {
    if (copied === "ok") return text.paste;
    if (copied === "failed") return command;
    return system === "mac" ? text.mac : text.other;
  };
</script>

<Notice show={computer && installed === false && !hidden}
  ><div
    data-app-offer
    role="region"
    aria-label={text.title}
    class="group flex min-h-12 min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 font-sans text-foreground hover:bg-sidebar-accent"
  >
    <!-- On hover the × takes the icon's place, so the words keep their width and the row keeps its height. --><span
      class="flex size-7 shrink-0 items-center justify-center"
      ><span
        aria-hidden="true"
        class="flex size-7 items-center justify-center rounded-lg bg-sidebar-accent text-muted-foreground group-hover:hidden group-focus-within:hidden [@media(hover:none)]:hidden"
        ><Icon icon="app-laptop" size={16} /></span
      ><IconButton
        label={text.notNow}
        size="icon-xs"
        class="hidden group-hover:inline-flex group-focus-within:inline-flex [@media(hover:none)]:inline-flex"
        onclick={hide}><Icon icon="x" /></IconButton
      ></span
    ><!-- The failed line is the command to select by hand, so the words stop being a link. --><a
      href={copied === "failed" ? undefined : DOWNLOAD}
      target="_blank"
      class="grid min-w-0 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      ><span class="text-sm font-medium break-words">{text.title}</span><span
        class={[
          "text-xs text-muted-foreground",
          copied === "failed"
            ? "select-all break-all font-mono"
            : "break-words",
        ]}>{hint()}</span
      ></a
    >{#if system === "windows"}<Button size="xs" href={DOWNLOAD} target="_blank"
        >{text.download}</Button
      >{:else}<Button size="xs" onclick={copy}
        >{copied === "ok" ? text.copied : text.copy}</Button
      >{/if}
  </div></Notice
>
