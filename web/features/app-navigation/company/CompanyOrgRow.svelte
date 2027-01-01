<script lang="ts">
  import type { DecoOrg } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  /** One of your deco organizations, with "Abrir" when it has a main room. */
  let {
    org,
    lang,
    onopen,
  }: {
    org: DecoOrg;
    lang: HomeLanguage;
    onopen?: (main: string) => void;
  } = $props();
  const openMain = () => {
    if (org.main) onopen?.(org.main);
  };
</script>

<li
  data-deco-org={org.id}
  class="flex min-h-12 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5"
>
  <RoomAvatar size="sm" title={org.name} {lang} surface="background" />
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm font-medium">{org.name}</span>
    {#if org.main}<span class="truncate text-xs leading-4 text-muted-foreground"
        >{homeText(lang, "orgMainRoom")}</span
      >{/if}
  </span>
  {#if org.main}<Button
      size="xs"
      variant="secondary"
      class="shrink-0"
      disabled={!onopen}
      onclick={openMain}>{homeText(lang, "open")}</Button
    >{/if}
</li>
