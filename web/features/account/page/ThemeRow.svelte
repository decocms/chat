<script lang="ts" module>
  const THEMES = [
    { value: "auto", label: "themeAuto" },
    { value: "light", label: "themeLight" },
    { value: "dark", label: "themeDark" },
  ] as const;
  export type Theme = (typeof THEMES)[number]["value"];
</script>

<script lang="ts">
  import ToggleGroup from "../../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../../lib/studio/ToggleGroupItem.svelte";
  import ThemeIcon from "../../app-navigation/ThemeIcon.svelte";
  import { homeText } from "../../home/copy";
  import { ROW } from "./look";
  import type { SettingsLanguage } from "./say";
  let {
    theme,
    lang,
    onTheme,
  }: {
    theme: Theme;
    lang: SettingsLanguage;
    onTheme: (theme: Theme) => void;
  } = $props();
  function choose(next: string) {
    if (next && next !== theme) onTheme(next as Theme);
  }
</script>

<div class={ROW}>
  <span id="settings-theme">{homeText(lang, "theme")}</span>
  <ToggleGroup
    type="single"
    variant="segmented"
    aria-labelledby="settings-theme"
    bind:value={() => theme, choose}
    >{#each THEMES as option (option.value)}<ToggleGroupItem
        value={option.value}
        aria-label={homeText(lang, option.label)}
        tooltip={homeText(lang, option.label)}
        iconOnly><ThemeIcon theme={option.value} /></ToggleGroupItem
      >{/each}</ToggleGroup
  >
</div>
