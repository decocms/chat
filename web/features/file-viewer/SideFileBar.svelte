<script lang="ts" module>
  const TONE = "text-muted-foreground hover:text-foreground";
</script>

<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { paneFocus } from "../room-layout/focus";
  import { externalFileURL, fileURL, viewerKind } from "./model";
  import type { SideFileSession, SideFileTarget } from "./side";
  import { hasSourceView } from "./sourceMode";
  import SourceToggle from "./SourceToggle.svelte";
  import VersionPicker from "./VersionPicker.svelte";
  import { whenConnected } from "./whenConnected";
  /** The title bar of the file beside the chat: its name and its controls. */
  let {
    owner,
    target,
    lang,
    current,
    onselect,
    close,
  }: {
    owner: SideFileSession;
    /** The file this bar was made for. */
    target: SideFileTarget;
    lang: "pt" | "en";
    current: () => boolean;
    onselect: (id: string) => void;
    close: () => void;
  } = $props();
  const t = (pt: string, en: string) => (lang === "en" ? en : pt);
  /** Markdown gets "Renderizado | Código" in the title bar; HTML does not. */
  const toggled = $derived(
    hasSourceView(viewerKind(target.witness.type, target.name)),
  );
  const expanded = $derived($paneFocus);
  const expand = whenConnected(() => {
    if (current()) paneFocus.update((on) => !on);
  });
  const closeFile = whenConnected(() => {
    if (!current() || owner.target() !== target) return;
    paneFocus.set(false);
    close();
  });
</script>

<header
  data-file-bar
  class="flex h-12 shrink-0 items-center gap-0.5 border-b border-border pr-2 pl-4"
>
  <!-- With the toggle, the name gives up some room, so the close button stays in a narrow pane. -->
  <h2
    class={[
      "m-0 flex-1 truncate font-sans text-sm font-semibold tracking-normal",
      toggled ? "min-w-10" : "min-w-16",
    ]}
    title={target.name}
  >
    {target.name}
  </h2>
  {#if toggled}<SourceToggle {lang} roomId={target.roomId} />{/if}
  <VersionPicker controller={owner.viewer} {lang} {onselect} />
  <IconButton
    label={t("Abrir em outra aba", "Open in a new tab")}
    tooltipSide="bottom"
    size="icon"
    class={TONE}
    href={externalFileURL(target, location.origin, false)}
    target="_blank"
    rel="noopener noreferrer"
    ><Icon icon="link-external-01" size={18} /></IconButton
  >
  <IconButton
    label={t("Baixar", "Download")}
    tooltipSide="bottom"
    size="icon"
    class={TONE}
    data-file-download
    href={fileURL(target)}
    download={target.name}><Icon icon="download-01" size={18} /></IconButton
  >
  <IconButton
    label={expanded
      ? t("Sair da tela cheia", "Exit full screen")
      : t("Expandir", "Expand")}
    tooltipSide="bottom"
    size="icon"
    class="{TONE} md:hidden"
    aria-pressed={expanded}
    data-file-expand
    onclick={expand}
    ><Icon
      icon={expanded ? "minimize-01" : "expand-01"}
      size={18}
    /></IconButton
  >
  <!-- On a computer the panel column's header has expand and the file's chip with its ×, so not here. -->
  <span aria-hidden="true" class="mx-1 h-5 w-px bg-border md:hidden"></span>
  <IconButton
    label={t("Fechar", "Close")}
    tooltipSide="bottom"
    size="icon"
    class="{TONE} md:hidden"
    onclick={closeFile}><Icon icon="x" size={18} /></IconButton
  >
</header>
