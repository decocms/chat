<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { MORE } from "./look";
  import type { BriefSummary } from "./summary.svelte";
  /** "+N mais" at the foot of a box, and "Mostrar menos". */
  let {
    box,
    summary,
    hidden,
    t,
  }: {
    box: keyof BriefSummary["more"];
    summary: BriefSummary;
    /** How many rows the short box leaves out. */
    hidden: number;
    t: Translate;
  } = $props();
  const toggle = () => summary.toggle(box);
  const label = () => t("+{n} mais", { n: hidden });
</script>

{#if hidden > 0}<li>
    <button type="button" data-brief-more={box} class={MORE} onclick={toggle}
      >{#if summary.more[box]}<Icon icon="chevron-up" size={14} />{t(
          "Mostrar menos",
        )}{:else}{label()}{/if}</button
    >
  </li>{/if}
