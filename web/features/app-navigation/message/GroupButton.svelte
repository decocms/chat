<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { groupAction } from "./people";
  /** Makes the group conversation with the people that you picked: two or more. */
  let {
    people,
    busy,
    lang,
    onmake,
  }: {
    /** How many you picked. */
    people: number;
    busy: boolean;
    lang: HomeLanguage;
    onmake: () => void;
  } = $props();
  const make = () => onmake();
</script>

<div class="flex flex-col gap-1">
  {#if people === 1}<p class="m-0 px-1 text-xs text-muted-foreground">
      {homeText(lang, "groupNote")}
    </p>{/if}
  <Button
    size="sm"
    data-new-message-confirm
    disabled={busy || people < 2}
    aria-busy={busy || undefined}
    onclick={make}>{groupAction(people, lang)}</Button
  >
</div>
