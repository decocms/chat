<script lang="ts" module>
  const SIDES = {
    "-1": {
      icon: "chevron-left",
      place: "left-3",
      image: "previousImage",
      file: "previousFile",
    },
    "1": {
      icon: "chevron-right",
      place: "right-3",
      image: "nextImage",
      file: "nextFile",
    },
  } as const;
</script>

<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { viewerText } from "../copy";
  /** To the file before (`-1`) or after (`1`), on its side of the stage. */
  let {
    lang,
    image,
    step,
    onstep,
  }: {
    lang: "pt" | "en";
    image: boolean;
    step: -1 | 1;
    onstep: (step: number) => void;
  } = $props();
  const side = () => SIDES[step];
  const go = () => onstep(step);
</script>

<IconButton
  label={viewerText(lang, image ? side().image : side().file)}
  size="icon"
  class={cn(
    "absolute top-1/2 -translate-y-1/2 rounded-full bg-call-button text-call-muted-foreground hover:bg-call-button-hover hover:text-call-foreground",
    side().place,
  )}
  onclick={go}><Icon icon={side().icon} size={20} /></IconButton
>
