<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { Translate } from "../../lib/translate";
  import type { SlotCard, SlotNeedView } from "./slotRows";
  export type ComposerSlotProps = {
    t: Translate;
    /** "field" when it is not given. */
    place?: "field" | "foot" | "stage";
    /** What waits for you here (Composer.svelte). */
    needs?: readonly SlotNeedView[];
    /** The open request, under its row. */
    card?: Snippet<[SlotCard]>;
    /** A phone's sheet is over the composer: the results go to the foot. */
    covered?: boolean;
    /** The stage: only while no composer is on screen with it. */
    active?: boolean;
    class?: string;
  };
</script>

<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import { connection } from "../snackbar/link";
  import { slotHost, snackbar } from "../snackbar/store";
  import { SlotHold } from "./slot/hold.svelte";
  import { SlotHost } from "./slot/host.svelte";
  import { SlotShown } from "./slot/shown.svelte";
  import SlotUnder from "./slot/SlotUnder.svelte";
  import SlotRow from "./SlotRow.svelte";

  /**
   * The one place of the app for what asks something of you, for the result of what you did and for the connection. It
   * shows one thing at a time (slotMachine.ts says which) and the rest waits. In a composer (`place` "field") it is the
   * first row of the box. Where no composer is on screen it is a card at the foot: of the app ("foot"), or of the call's
   * stage ("stage"). There it has only the results and the connection: the list on that screen has the requests.
   */
  const props: ComposerSlotProps = $props();
  const snacks = snackbar.state;
  const host = new SlotHost(
    {
      props,
      get current() {
        return $slotHost;
      },
    },
    // The slot that draws the results next does not show the field's error again.
    () => slot.dropNote(),
  );
  const hold = new SlotHold();
  const slot = new SlotShown(
    {
      props,
      get own() {
        return host.own;
      },
      get results() {
        return $snacks;
      },
      get link() {
        return $connection;
      },
    },
    hold,
  );
  const place = $derived(props.place ?? "field");
</script>

<!-- Always there, so a screen reader hears what comes; a failure is an alert on its own row, or in its detail. -->
<p
  bind:this={host.root}
  role="status"
  aria-live="polite"
  data-slot-said
  class="sr-only"
>
  {slot.said}
</p>
<div
  class={place === "field"
    ? [
        "grid",
        slot.row ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        (slot.row ? slot.view.pushed : slot.closing) &&
          "transition-[grid-template-rows] duration-180 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
      ]
    : "contents"}
>
  {#if (slot.row || slot.closing) && slot.drawn}
    <div
      bind:this={hold.box}
      inert={!slot.row}
      data-composer-slot={slot.kind}
      data-slot-place={place}
      data-slot-covers={place === "field" && slot.row && !slot.view.pushed
        ? ""
        : undefined}
      data-slot-waiting={slot.view.waiting.length || undefined}
      role={slot.role}
      aria-label={slot.need ? slot.drawn.title : undefined}
      onclickcapture={hold.guardClick}
      onkeydowncapture={hold.guardKey}
      onpointerdown={hold.touch}
      onpointermove={hold.touch}
      onfocusin={hold.focusIn}
      onfocusout={hold.focusOut}
      class={cn(
        "flex min-w-0 flex-col overflow-hidden font-sans text-sm text-foreground",
        place === "field"
          ? "min-h-0 border-b border-border"
          : "pointer-events-auto left-1/2 w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl bg-muted shadow-lg outline-1 outline-hairline",
        props.class,
      )}
    >
      {#key slot.key}<SlotRow row={slot.drawn} enter={slot.enter} />{/key}
      {#if slot.opened && props.card}<SlotUnder
          >{@render props.card(slot.card)}</SlotUnder
        >{/if}
    </div>{/if}
</div>
