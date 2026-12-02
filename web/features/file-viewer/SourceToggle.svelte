<script lang="ts">
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import { viewerText } from "./copy";
  import { sourceMode, type SourceMode } from "./sourceMode";
  /** "Renderizado | Código" in a file's title bar: an HTML or Markdown file drawn, or its source. */
  let { lang }: { lang: "pt" | "en" } = $props();
  const text = (key: Parameters<typeof viewerText>[1]) => viewerText(lang, key);
</script>

<ToggleGroup
  type="single"
  variant="segmented"
  size="sm"
  aria-label={text("view")}
  data-file-source-toggle
  class="shrink-0"
  bind:value={
    () => $sourceMode,
    (next) => {
      // A click on the chosen option sends "": the choice stays.
      if (next === "rendered" || next === "code")
        sourceMode.set(next as SourceMode);
    }
  }
  ><ToggleGroupItem value="rendered" class="px-2 text-xs"
    >{text("rendered")}</ToggleGroupItem
  ><ToggleGroupItem value="code" class="px-2 text-xs"
    >{text("code")}</ToggleGroupItem
  ></ToggleGroup
>
