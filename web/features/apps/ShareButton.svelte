<script lang="ts">
  // The link button on a room app's card and in its top bar (web/features/apps/share.ts): one look, one popover,
  // one state. Outline: private. Filled with a dot and "Público": anyone with the link sees the app.
  import type { AppShare } from "./share";
  import { setShareLink, shareLinks } from "./share";
  import { copyChatText } from "../chat/clipboard";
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
    t,
    class: className = "",
  }: {
    share: AppShare;
    fileId: string;
    t: (text: string) => string;
    class?: string;
  } = $props();
  let open = $state(false),
    busy = $state(false);
  const link = $derived($shareLinks[fileId]);
  $effect(() => {
    const id = fileId;
    if ($shareLinks[id] !== undefined) return;
    void share.state(id).then((found) => setShareLink(id, found));
  });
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
  const rows = $derived([
    {
      value: "private" as const,
      icon: "lock-01" as const,
      label: t("Privado"),
      hint: t("Só quem está na sala"),
    },
    {
      value: "public" as const,
      icon: "globe-02" as const,
      label: t("Público"),
      hint: t("Qualquer pessoa com o link"),
    },
  ]);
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
              aria-label={t("Quem vê este app")}
              class={cn(
                "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 font-sans text-xs font-medium transition-colors",
                link
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
                className,
              )}
              ><Icon icon="link-01" size={16} />{#if link}<span
                  >{t("Público")}</span
                ><span
                  aria-hidden="true"
                  class="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-background bg-primary-foreground"
                ></span>{/if}</button
            >{/snippet}</PopoverTrigger
        >{/snippet}</TooltipTrigger
    ><TooltipContent side="bottom"
      >{link
        ? t("Público: qualquer pessoa com o link")
        : t("Privado: só quem está na sala")}</TooltipContent
    ></Tooltip
  ><PopoverContent
    align="end"
    sideOffset={6}
    class="w-72 p-3 font-sans text-sm"
  >
    <p class="m-0 mb-2 text-xs font-semibold text-muted-foreground">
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
            "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-60",
            on && "bg-accent",
          )}
          onclick={() => void set(row.value)}
          ><Icon icon={row.icon} size={16} /><span class="grid flex-1"
            ><span class="font-medium">{row.label}</span><span
              class="text-xs text-muted-foreground">{row.hint}</span
            ></span
          >{#if on}<Icon icon="check-circle" size={16} />{/if}</button
        >{/each}
    </div>
    {#if link}<div class="mt-3 flex items-center gap-1">
        <input
          readonly
          value={link.url}
          aria-label={t("Link público")}
          class="h-8 min-w-0 flex-1 rounded-lg border bg-muted px-2 text-xs"
        /><button
          type="button"
          data-app-share-copy
          class="h-8 cursor-pointer rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground"
          onclick={() => void copyChatText(link.url)}>{t("Copiar")}</button
        >
      </div>
      <button
        type="button"
        data-app-share-off
        disabled={busy}
        class="mt-2 cursor-pointer text-xs text-destructive hover:underline"
        onclick={() => void set("private")}>{t("Desativar link")}</button
      >{/if}
  </PopoverContent></Popover
>
