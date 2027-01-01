<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import ErrorState from "../../../lib/components/ErrorState.svelte";
  import type { Translate } from "../../../lib/translate";
  /** In the place of a room that cannot open: why, and where you can go from here. */
  let {
    phase,
    generation,
    title,
    t,
    onhome,
    onretry,
    children,
  }: {
    /** Which opening of a room this is about: a click on an older one does nothing (RoomStatus). */
    phase: string;
    generation: number;
    title: string;
    t: Translate;
    onhome: (event: MouseEvent) => void;
    /** None: to try again cannot help. */
    onretry?: (event: MouseEvent) => void;
    children?: Snippet;
  } = $props();
</script>

<main
  data-room-status={phase}
  data-room-generation={generation}
  class="mx-auto flex min-h-[50dvh] w-full max-w-xl flex-col justify-center gap-4 p-6 font-sans text-sm leading-6 text-foreground"
>
  <ErrorState {title} />
  {@render children?.()}
  {#if onretry}<Button variant="outline" onclick={onretry}
      >{t("Tentar de novo")}</Button
    >{/if}
  <Button variant="ghost" onclick={onhome}>{t("suas salas")}</Button>
</main>
