<script lang="ts">
  import type { AppRelease } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import {
    downloadText,
    type DownloadCopyKey,
    type DownloadLang,
  } from "./copy";
  import {
    PLAY_STORE,
    browserAppOffer,
    downloadsFor,
    type Download,
    type DownloadPlatform,
  } from "./platform";
  import { firstSteps, getText, releasePage, versionText } from "./words";

  /** The newest release's files: this computer's first, then how to open the app, then the other systems'. */
  let {
    release,
    platform,
    lang,
  }: {
    release: AppRelease;
    platform: DownloadPlatform;
    lang: DownloadLang;
  } = $props();
  const text = (key: DownloadCopyKey | Download) => downloadText(lang, key);
  /** Android has the app on Google Play; iPhone and iPad keep the "on your computer" line (no App Store app yet). */
  const android = browserAppOffer() === "android";
  const assets = $derived(release.assets);
  const files = $derived(downloadsFor(platform));
  const steps = $derived(firstSteps(platform, files.main.length > 0));
</script>

<div class="flex flex-col gap-3">
  {#if files.main.length}{#each files.main as file (file)}{#if assets[file]}<Button
          size="lg"
          class="w-full"
          href={assets[file]}
          data-download={file}
          ><Icon icon="download-01" />{getText(lang, file)}</Button
        >{/if}{/each}
    {#if files.main.length > 1}<p class="m-0 text-xs text-muted-foreground">
        {text("whichMac")}
      </p>{/if}
    {#each files.secondary as file (file)}{#if assets[file]}<Button
          variant="outline"
          class="w-full"
          href={assets[file]}
          data-download={file}>{text(file)}</Button
        >{/if}{/each}
  {:else if android}<Button
      size="lg"
      class="w-full"
      href={PLAY_STORE}
      target="_blank"
      rel="noopener"
      data-download="play"><Icon icon="download-01" />{text("play")}</Button
    >
    <p class="m-0 text-xs text-muted-foreground">{text("android")}</p>
  {:else}<p class="m-0">{text("phone")}</p>{/if}
  <p class="m-0 text-xs text-muted-foreground">
    <a
      class="text-muted-foreground underline-offset-2 hover:underline"
      href={releasePage(release)}
      target="_blank"
      rel="noopener noreferrer">{versionText(lang, release)}</a
    >
  </p>
</div>
{#if steps.length}<section class="flex flex-col gap-2">
    <h2 class="m-0 text-sm font-semibold">{text("first")}</h2>
    <ol class="m-0 flex list-decimal flex-col gap-1 pl-5">
      {#each steps as step (step)}<li class="break-words">
          {text(step)}
        </li>{/each}
      <li>{text("then")}</li>
    </ol>
  </section>{/if}
<section class="flex flex-col gap-2">
  <h2 class="m-0 text-sm font-semibold">
    {text(files.main.length ? "other" : "all")}
  </h2>
  <ul class="m-0 flex list-none flex-col gap-1 p-0">
    {#each files.rest as file (file)}{#if assets[file]}<li>
          <a
            class="text-foreground underline-offset-2 hover:underline"
            href={assets[file]}
            data-download={file}>{text(file)}</a
          >
        </li>{/if}{/each}
  </ul>
</section>
