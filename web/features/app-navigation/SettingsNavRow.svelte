<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import { settingsText, type SettingsSection } from "../account/settings";
  import type { HomeLanguage } from "../home/copy";
  import RoomRow from "./RoomRow.svelte";
  /** A section of the settings page, in its sidebar. */
  let {
    id,
    icon,
    selected,
    lang,
    onopen,
  }: {
    id: SettingsSection;
    icon: IconName;
    selected: boolean;
    lang: HomeLanguage;
    onopen: (id: SettingsSection) => void;
  } = $props();
  const open = () => onopen(id);
</script>

<RoomRow
  href={`#${id}`}
  label={settingsText(lang, id)}
  {selected}
  onopen={open}
>
  {#snippet leading()}<Icon
      {icon}
      size={16}
      class="shrink-0 text-muted-foreground"
    />{/snippet}
</RoomRow>
