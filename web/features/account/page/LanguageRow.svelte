<script lang="ts" module>
  const LANGUAGES = ["pt", "en"] as const;
</script>

<script lang="ts">
  import ToggleGroup from "../../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../../lib/studio/ToggleGroupItem.svelte";
  import { homeText } from "../../home/copy";
  import { ROW } from "./look";
  import type { SettingsLanguage } from "./say";
  let {
    lang,
    onLanguage,
  }: {
    lang: SettingsLanguage;
    onLanguage: (lang: SettingsLanguage) => void;
  } = $props();
  function choose(next: string) {
    if ((next === "pt" || next === "en") && next !== lang) onLanguage(next);
  }
</script>

<div class={ROW}>
  <span id="settings-language">{homeText(lang, "language")}</span>
  <ToggleGroup
    type="single"
    variant="segmented"
    aria-labelledby="settings-language"
    bind:value={() => lang, choose}
    >{#each LANGUAGES as language (language)}<ToggleGroupItem value={language}
        >{language.toUpperCase()}</ToggleGroupItem
      >{/each}</ToggleGroup
  >
</div>
