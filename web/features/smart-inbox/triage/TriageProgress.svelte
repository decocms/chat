<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { TriageScreen } from "./screen.svelte";
  /** ‹ "Feito hoje: N · N esperando" ›; a phone has no arrows (a swipe moves). */
  let {
    screen,
    done,
    waiting,
    t,
  }: {
    screen: TriageScreen;
    /** "Feito hoje: N": what you did with today's summary. */
    done: number;
    /** "N esperando": what is still open in the queue, the item on screen included. */
    waiting: number;
    t: Translate;
  } = $props();
  const first = () => screen.triage.at === 0;
  const last = () => screen.triage.at >= screen.triage.items.length - 1;
  const today = () => t("Feito hoje: {n}", { n: done });
  const left = () => t("{n} esperando", { n: waiting });
</script>

<div
  data-triage-progress
  class="flex items-center justify-center gap-2.5 text-[13px] text-muted-foreground tabular-nums"
>
  <IconButton
    label={t("Anterior (K)")}
    size="icon-sm"
    class="rounded-full text-muted-foreground max-md:hidden"
    disabled={first()}
    data-triage-prev
    onclick={screen.previous}><Icon icon="chevron-left" size={16} /></IconButton
  >
  <span
    data-triage-position
    class="flex items-center gap-1.5 whitespace-nowrap"
    aria-live="polite"
    ><span class="text-foreground">{today()}</span><span aria-hidden="true"
      >·</span
    ><span>{left()}</span></span
  >
  <IconButton
    label={t("Próxima (J)")}
    size="icon-sm"
    class="rounded-full text-muted-foreground max-md:hidden"
    disabled={last()}
    data-triage-next
    onclick={screen.next}><Icon icon="chevron-right" size={16} /></IconButton
  >
</div>
