<script lang="ts">
  import { untrack } from "svelte";
  import type { AppRelease } from "../../../shared/schemas";
  import AuthFrame from "../auth/AuthFrame.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { fetchAppRelease } from "./api";
  import {
    downloadText,
    type DownloadCopyKey,
    type DownloadLang,
  } from "./copy";
  import DownloadCommand from "./DownloadCommand.svelte";
  import DownloadFiles from "./DownloadFiles.svelte";
  import { browserPlatform, type DownloadPlatform } from "./platform";
  import { RELEASES } from "./words";

  /** /download: the deco.chat app for this computer (docs/app.md). Public. The files come from the newest release
   *  (/auth/app); when the server cannot read it, the page links to the release page on GitHub, never a dead button. */
  let {
    lang,
    origin = location.origin,
    load = fetchAppRelease,
    detect = browserPlatform,
  }: {
    lang: DownloadLang;
    origin?: string;
    load?: () => Promise<AppRelease | null>;
    detect?: () => Promise<DownloadPlatform>;
  } = $props();
  const text = (key: DownloadCopyKey) => downloadText(lang, key);
  let release = $state<"loading" | AppRelease | null>("loading"),
    platform = $state<DownloadPlatform | null>(null);
  const start = () => {
    let live = true;
    void load().then((r) => live && (release = r));
    void detect().then((p) => live && (platform = p));
    return () => {
      live = false;
    };
  };
  $effect(() => untrack(start));
</script>

<AuthFrame title={text("title")}>
  <p class="m-0 text-muted-foreground">{text("lead")}</p>
  {#if release === "loading" || !platform}<p
      role="status"
      class="m-0 text-muted-foreground"
    >
      {text("loading")}
    </p>
  {:else if release === null}<div
      class="flex flex-col gap-3"
      data-download-failed
    >
      <p role="alert" class="m-0">{text("failed")}</p>
      <Button
        size="lg"
        class="w-full"
        href={RELEASES}
        target="_blank"
        rel="noopener noreferrer"
        ><Icon icon="link-external-01" />{text("github")}</Button
      >
    </div>
  {:else}<DownloadFiles {release} {platform} {lang} />
  {/if}
  <DownloadCommand {origin} {lang} />
  <a
    class="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
    href="/">{text("open")}</a
  >
</AuthFrame>
