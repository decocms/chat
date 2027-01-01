<script lang="ts">
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import type { DocumentAppSize } from "../appMarkers";
  /** One select for the app's height (Gui #3153), not three buttons. */
  let {
    size,
    onsize,
    t,
  }: {
    size: DocumentAppSize;
    onsize: (size: DocumentAppSize) => void;
    t: (text: string) => string;
  } = $props();
  const sizesIn = (words: typeof t) => [
    { value: "p", label: words("Pequeno") },
    { value: "m", label: words("Médio") },
    { value: "g", label: words("Grande") },
  ];
  const sizes = $derived(sizesIn(t));
  const pick = (next: string) => {
    if (next === "p" || next === "m" || next === "g") onsize(next);
  };
</script>

<Select items={sizes} bind:value={() => size, pick}
  ><SelectTrigger size="xs" aria-label={t("Tamanho")} class="w-auto"
    ><SelectValue /></SelectTrigger
  ><SelectContent class="font-sans"
    >{#each sizes as item (item.value)}<SelectItem
        value={item.value}
        label={item.label}>{item.label}</SelectItem
      >{/each}</SelectContent
  ></Select
>
