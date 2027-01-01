<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  /** "Escolher ícone · opcional" (mock 4): one low row; it opens "Ícone da sala" with no room yet. */
  let {
    url,
    title,
    disabled,
    lang,
    onpick,
    ref = $bindable(null),
  }: {
    /** The image already picked. */
    url: string | null;
    title: string;
    disabled: boolean;
    lang: HomeLanguage;
    onpick: () => void;
    ref?: HTMLButtonElement | null;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
</script>

{#snippet picture()}{#if url}<Avatar
      subject={{ kind: "room", title, picture: url }}
      size="sm"
    />{:else}<span
      class="grid size-8 shrink-0 place-items-center rounded-[0.625rem] border border-dashed border-muted-foreground text-muted-foreground"
      ><Icon icon="image-01" size={16} /></span
    >{/if}{/snippet}

<button
  bind:this={ref}
  type="button"
  data-new-room-icon={url ? "picked" : "empty"}
  {disabled}
  class="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent p-1 text-left text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
  onclick={onpick}
  >{@render picture()}<span class="min-w-0 truncate"
    >{url ? t("Trocar ícone") : t("Escolher ícone")}{#if !url}<span
        class="text-muted-foreground">{` · ${t("opcional")}`}</span
      >{/if}</span
  ></button
>
