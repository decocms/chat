<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import {
    downloadText,
    type DownloadCopyKey,
    type DownloadLang,
  } from "./copy";

  /** "Pelo Terminal": the one command that installs the app, the CLI and the plugin, with "Copiar". */
  let { origin, lang }: { origin: string; lang: DownloadLang } = $props();
  const text = (key: DownloadCopyKey) => downloadText(lang, key);
  const command = $derived(`curl -fsSL ${origin}/setup.sh | sh`);
  let copied = $state<"" | "ok" | "failed">("");
  async function write() {
    try {
      await navigator.clipboard.writeText(command);
      copied = "ok";
    } catch {
      copied = "failed";
    }
  }
  const copy = () => void write();
</script>

<section class="flex flex-col gap-2">
  <h2 class="m-0 text-sm font-semibold">{text("terminal")}</h2>
  <p class="m-0 text-xs text-muted-foreground">{text("terminalHelp")}</p>
  <div class="flex items-center gap-2 rounded-lg bg-muted p-2 pl-3">
    <code
      class="min-w-0 flex-1 select-all break-words font-mono text-xs"
      data-setup-command>{command}</code
    ><Button size="sm" variant="outline" onclick={copy}
      ><Icon icon="copy-01" />{text(
        copied === "ok" ? "copied" : "copy",
      )}</Button
    >
  </div>
  {#if copied === "failed"}<p
      role="alert"
      class="m-0 text-xs text-destructive-text"
    >
      {text("copyFailed")}
    </p>{/if}
</section>
