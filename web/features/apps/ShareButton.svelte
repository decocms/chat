<script lang="ts">
  // "Compartilhar" on a room app's card and in its top bar (web/features/apps/share.ts): one look, one popover,
  // one state. The popover copies the two links (the room with the app beside, the app alone) and sets who sees the
  // app. Outline: private. Filled with a dot: anyone with the link sees the app.
  import type { AppShare } from "./share";
  import {
    appShareLinks,
    appShareVisibility,
    askShareLink,
    setShareLink,
    shareLinks,
  } from "./share";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { mergeProps } from "bits-ui";
  let {
    share,
    fileId,
    tool,
    t,
    labeled = false,
    class: className = "",
  }: {
    share: AppShare;
    fileId: string;
    /** The app's name: apps/<tool>.html. */
    tool: string;
    t: (text: string) => string;
    /** The top bar's button says "Compartilhar" when the bar is 26rem or wider (the app's name keeps its room); the
     *  chat card's is the icon alone. */
    labeled?: boolean;
    class?: string;
  } = $props();
  let open = $state(false),
    busy = $state(false);
  const link = $derived($shareLinks[fileId]);
  // Reads only the file, not `shareLinks`: another card's answer must not run it again.
  $effect(() => askShareLink(share, fileId));
  async function set(next: "private" | "public") {
    if (busy || (next === "public") === !!link) return;
    busy = true;
    if (next === "public") {
      const made = await share.publish(fileId);
      if (made) setShareLink(fileId, made);
    } else if (link && (await share.unpublish(link.token)))
      setShareLink(fileId, null);
    busy = false;
  }
  const links = $derived(
    appShareLinks(location.origin, share.roomId, tool, link),
  );
  const copies = $derived([
    {
      key: "room",
      icon: "layout-right" as const,
      label: t("Link do app na sala"),
      hint: t("Abre a sala com o app ao lado"),
      url: links.room,
    },
    {
      key: "app",
      icon: "link-external-01" as const,
      label: t("Link direto do app"),
      hint: link
        ? t("Só o app, para qualquer pessoa com o link")
        : t("Só o app, para quem está na sala"),
      url: links.app,
    },
  ]);
  const rows = $derived(appShareVisibility(share, t));
</script>

<Popover bind:open
  ><Tooltip
    ><TooltipTrigger
      >{#snippet child({ props: tip })}<PopoverTrigger
          >{#snippet child({ props: pop })}<button
              {...mergeProps(tip, pop)}
              type="button"
              data-app-share
              data-public={link ? "" : undefined}
              aria-label={t("Compartilhar")}
              class={cn(
                "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 font-sans text-xs font-medium transition-colors",
                link
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
                className,
              )}
              ><Icon icon="share-06" size={16} />{#if labeled}<span
                  class="hidden @[26rem]:inline">{t("Compartilhar")}</span
                >{:else if link}<span>{t("Público")}</span>{/if}{#if link}<span
                  aria-hidden="true"
                  class="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-background bg-primary-foreground"
                ></span>{/if}</button
            >{/snippet}</PopoverTrigger
        >{/snippet}</TooltipTrigger
    ><TooltipContent side="bottom"
      >{t("Compartilhar")} · {share.private
        ? t("Sala privada: só membros abrem este app")
        : link
          ? t("Público: qualquer pessoa com o link")
          : t("Privado: só quem está na sala")}</TooltipContent
    ></Tooltip
  ><PopoverContent
    align="end"
    sideOffset={6}
    collisionPadding={8}
    class="w-88 max-w-(--bits-popover-content-available-width) p-3 font-sans text-sm"
  >
    <p class="m-0 mb-2 px-3 text-xs font-semibold text-muted-foreground">
      {t("Compartilhar")}
    </p>
    <div class="grid gap-1">
      {#each copies as row (row.key)}<button
          type="button"
          data-app-share-copy={row.key}
          data-url={row.url}
          class="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent"
          onclick={() =>
            void share.copy(row.url).then((ok) => ok && (open = false))}
          ><Icon icon={row.icon} size={16} /><span class="grid flex-1 gap-0.5"
            ><span class="font-medium">{row.label}</span><span
              class="text-xs text-muted-foreground">{row.hint}</span
            ></span
          ><Icon icon="copy-01" size={16} /></button
        >{/each}
    </div>
    {#if share.private}<p
        data-app-share-private
        class="m-0 mt-4 flex items-center gap-2 px-3 text-xs text-muted-foreground"
      >
        <Icon icon="lock-01" size={14} />{t(
          "Sala privada: só membros abrem este app",
        )}
      </p>{:else}
      <p class="m-0 mt-4 mb-2 px-3 text-xs font-semibold text-muted-foreground">
        {t("Quem vê este app")}
      </p>
      <div
        role="radiogroup"
        aria-label={t("Quem vê este app")}
        class="grid gap-1"
      >
        {#each rows as row (row.value)}{@const on =
            (row.value === "public") === !!link}<button
            type="button"
            role="radio"
            aria-checked={on}
            disabled={busy || link === undefined}
            data-app-share-option={row.value}
            class={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-60",
              on && "bg-accent",
            )}
            onclick={() => void set(row.value)}
            ><Icon icon={row.icon} size={16} /><span class="grid flex-1 gap-0.5"
              ><span class="font-medium">{row.label}</span><span
                class="text-xs text-muted-foreground">{row.hint}</span
              ></span
            >{#if on}<Icon icon="check-circle" size={16} />{/if}</button
          >{/each}
      </div>
    {/if}
  </PopoverContent></Popover
>
