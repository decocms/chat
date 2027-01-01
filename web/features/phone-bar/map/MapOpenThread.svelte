<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { MAP_LABEL } from "./look";
  /** "Esta thread", first in the map over the thread itself: its name and state, and a tap shows what you do to it. */
  let {
    t,
    name,
    line,
    onclick,
  }: {
    t: Translate;
    name: string;
    /** Its status and its tasks. */
    line: string;
    onclick(): void;
  } = $props();
  const label = () =>
    [name, line, t("Ações da thread")].filter(Boolean).join(". ");
</script>

<div class="flex flex-col gap-1.5">
  <p class={MAP_LABEL}>{t("Esta thread")}</p>
  <Button
    variant="ghost"
    data-phone-map-place="thread"
    data-phone-map-more
    aria-label={label()}
    class="h-auto min-h-14 w-full justify-start gap-3 rounded-xl bg-muted px-3 py-2 text-left whitespace-normal"
    {onclick}
    ><Icon
      icon="message-circle-01"
      size={20}
      class="size-5 text-muted-foreground"
    /><span class="flex min-w-0 flex-1 flex-col"
      ><span class="line-clamp-2 break-words">{name}</span>{#if line}<span
          class="truncate text-xs leading-4 font-normal text-muted-foreground"
          >{line}</span
        >{/if}</span
    ><Icon
      icon="chevron-right"
      size={20}
      class="size-5 shrink-0 text-muted-foreground"
    /></Button
  >
</div>
