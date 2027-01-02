<script lang="ts">
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import { viewerText } from "./copy";
  import { chooseSourceMode, sourceMode, type SourceMode } from "./sourceMode";
  import { reportSourceMode } from "./api";
  /** "Renderizado | Código" in a file's title bar: a Markdown file formatted, or its source. `roomId`: the file's
   *  room, for the `file_source_mode` event. */
  let { lang, roomId }: { lang: "pt" | "en"; roomId: string } = $props();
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
    () => sourceMode.current,
    (next) => {
      // A click on the chosen option sends "": the choice stays.
      if (
        (next === "rendered" || next === "code") &&
        next !== sourceMode.peek()
      ) {
        chooseSourceMode(next as SourceMode);
        reportSourceMode(roomId, next);
      }
    }
  }
  ><ToggleGroupItem value="rendered" class="px-2 text-xs"
    >{text("rendered")}</ToggleGroupItem
  ><ToggleGroupItem value="code" class="px-2 text-xs"
    >{text("code")}</ToggleGroupItem
  ></ToggleGroup
>
