<script lang="ts">
  import type { HeadlinePart } from "./words";
  import type { Translate } from "../../../lib/translate";
  /** The greeting with the counts: "Bom dia, Ana. 2 precisam de você, 1 parece concluída e 3 estão paradas." */
  let {
    hello,
    parts,
    allDone,
    t,
  }: {
    /** "Bom dia, Ana" */
    hello: string;
    parts: readonly HeadlinePart[];
    allDone: boolean;
    t: Translate;
  } = $props();
  const before = (i: number) => {
    if (!i) return "";
    return i === parts.length - 1 ? ` ${t("e")} ` : ", ";
  };
</script>

<p
  data-brief-headline
  class={[
    "m-0 leading-6",
    allDone ? "text-muted-foreground" : "text-foreground",
  ]}
>
  {hello}.
  {#each parts as part, i (part.text)}{before(i)}{#if part.strong && !allDone}<b
        class="font-semibold">{part.text}</b
      >{:else}{part.text}{/if}{:else}{t(
      "Nada esperando você agora.",
    )}{/each}{#if parts.length}.{/if}
</p>
