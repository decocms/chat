<script lang="ts">
  import { onMount } from "svelte";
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
  import {
    PLAY_STORE,
    browserAppOffer,
    browserPlatform,
    downloadsFor,
    type Download,
    type DownloadPlatform,
  } from "./platform";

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
  /** Where the app is released (decocms/chat-desktop since Dec 2026; up to 1.10.59 it was decocms/chat's tray-v). */
  const RELEASES = "https://github.com/decocms/chat-desktop/releases";
  /** This release's page, in the repo its files come from. */
  const releasePage = (r: AppRelease) =>
    `${
      Object.values(r.assets)
        .map(
          (url) =>
            url.match(
              /^(https:\/\/github\.com\/[^/]+\/[^/]+\/releases)\/download\//,
            )?.[1],
        )
        .find(Boolean) ?? RELEASES
    }/tag/${r.tag}`;
  const text = (
    key: DownloadCopyKey | Download,
    vars?: Record<string, string>,
  ) => downloadText(lang, key, vars);
  let release = $state<"loading" | AppRelease | null>("loading"),
    platform = $state<DownloadPlatform | null>(null),
    copied = $state<"" | "ok" | "failed">("");
  onMount(() => {
    let live = true;
    void load().then((r) => live && (release = r));
    void detect().then((p) => live && (platform = p));
    return () => {
      live = false;
    };
  });
  /** Android has the app on Google Play; iPhone and iPad keep the "on your computer" line (no App Store app yet). */
  const android = browserAppOffer() === "android";
  const command = $derived(`curl -fsSL ${origin}/setup.sh | sh`);
  const files = $derived(downloadsFor(platform ?? { os: "other", arch: null }));
  const steps = $derived(
    platform?.os === "mac"
      ? (["mac1", "mac2", "mac3"] as const)
      : platform?.os === "windows"
        ? (["win1", "win2", "win3"] as const)
        : platform?.os === "linux" && files.main.length
          ? (["linux1", "linux2"] as const)
          : [],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      copied = "ok";
    } catch {
      copied = "failed";
    }
  }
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
  {:else}{@const assets = release.assets}
    <div class="flex flex-col gap-3">
      {#if files.main.length}{#each files.main as file (file)}{#if assets[file]}<Button
              size="lg"
              class="w-full"
              href={assets[file]}
              data-download={file}
              ><Icon icon="download-01" />{text("get", {
                system: text(file),
              })}</Button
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
          rel="noopener noreferrer"
          >{text("version", { version: release.version })}</a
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
  {/if}
  <section class="flex flex-col gap-2">
    <h2 class="m-0 text-sm font-semibold">{text("terminal")}</h2>
    <p class="m-0 text-xs text-muted-foreground">{text("terminalHelp")}</p>
    <div class="flex items-center gap-2 rounded-lg bg-muted p-2 pl-3">
      <code
        class="min-w-0 flex-1 select-all break-words font-mono text-xs"
        data-setup-command>{command}</code
      ><Button size="sm" variant="outline" onclick={() => void copy()}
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
  <a
    class="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
    href="/">{text("open")}</a
  >
</AuthFrame>
