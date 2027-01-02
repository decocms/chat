<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { MAP_LABEL } from "./look";
  /** "Esta thread", over a list or a pane: a tap closes what is over the thread. */
  let { t, name, onclick }: { t: Translate; name: string; onclick(): void } =
    $props();
</script>

<div class="flex flex-col gap-1.5">
  <p class={MAP_LABEL}>{t("Esta thread")}</p>
  <Button
    variant="ghost"
    data-phone-map-place="thread"
    class="h-auto min-h-12 w-full justify-start gap-3 rounded-xl bg-muted px-3 py-2 text-left whitespace-normal"
    {onclick}
    ><Icon
      icon="message-circle-01"
      size={20}
      class="size-5 text-muted-foreground"
    /><span class="line-clamp-2 min-w-0 flex-1 break-words">{name}</span
    ></Button
  >
</div>
