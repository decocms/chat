<script lang="ts">
  import { Portal } from "bits-ui";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  /**
   * A live pin (kind "live", Gui #3121): an https site shown inside the room, e.g. someone's local dev through a
   * cloudflared tunnel, so the people and Claudes in an epic iterate on one page together. A floating window over
   * the room (full screen on phones). The page is another origin in a sandbox, so it never reaches deco.chat's
   * cookies or APIs; the strip on top says it is an outside site, whose, and who pinned it.
   *
   * It is portalled to <body>: the pins sit in the sidebar's "Fixados" slide, whose `translate` makes it the
   * containing block of a `fixed` child, and the sidebar's `overflow-hidden` then clipped the window to the
   * sidebar column (a 62vw window, right-aligned in a narrower column, lost its left part).
   */
  let {
    href,
    host,
    by,
    onclose,
    t,
  }: {
    href: string;
    host: string;
    by: string;
    onclose: () => void;
    t: (text: string, vars?: Record<string, string | number>) => string;
  } = $props();
  let reload = $state(0);
  const reloadPage = () => {
    reload++;
  };
  const frameName = () => t("Site externo · {host}", { host });
  const pinnedBy = () =>
    by ? ` · ${t("fixado por {name}", { name: by })}` : "";
</script>

<Portal
  ><div
    data-live-frame={href}
    role="dialog"
    aria-label={frameName()}
    class="fixed inset-0 z-40 flex flex-col overflow-hidden bg-background font-sans text-foreground shadow-2xl md:inset-auto md:right-4 md:bottom-4 md:h-[min(640px,75vh)] md:w-[min(880px,62vw)] md:rounded-surface md:border md:border-warning/40"
  >
    <div
      class="flex min-w-0 items-center gap-2 border-b border-warning/30 bg-warning/15 py-1 pr-1 pl-3 text-xs"
    >
      <Icon icon="globe-02" size={14} class="shrink-0 text-warning" />
      <span class="min-w-0 flex-1 truncate"
        ><b class="font-semibold">{t("Site externo")}</b> · {host}{pinnedBy()}</span
      >
      <IconButton label={t("Recarregar")} onclick={reloadPage}
        ><Icon icon="refresh-cw-01" /></IconButton
      >
      <a
        {href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("Abrir em nova aba")}
        title={t("Abrir em nova aba")}
        class="flex size-8 items-center justify-center rounded-lg text-foreground hover:bg-muted"
        ><Icon icon="link-external-01" size={16} /></a
      >
      <IconButton label={t("Fechar")} onclick={onclose}
        ><Icon icon="x" /></IconButton
      >
    </div>
    {#key reload}<iframe
        src={href}
        title={frameName()}
        sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
        referrerpolicy="no-referrer"
        class="min-h-0 w-full flex-1 border-0 bg-white"
      ></iframe>{/key}
  </div></Portal
>
