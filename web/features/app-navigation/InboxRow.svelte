<script lang="ts">
  import StateBadge from "../waits/StateBadge.svelte";
  import type { NeedsYouHere } from "../waits/model";
  import Icon from "../../lib/studio/Icon.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import RoomRow from "./RoomRow.svelte";
  /** Your Inbox for all rooms as a row under Home, with how many things wait on you. */
  let {
    selected,
    waiting,
    lang,
    oninbox,
  }: {
    selected: boolean;
    /** Everything that waits on you (waits/model.ts needsYouHere): the tray's StateBadge. */
    waiting: NeedsYouHere;
    lang: HomeLanguage;
    oninbox: () => void;
  } = $props();
</script>

<RoomRow
  href="/?inbox"
  label={homeText(lang, "inbox")}
  {selected}
  onopen={oninbox}
>
  {#snippet leading()}<Icon
      icon="inbox-01"
      size={16}
      class="shrink-0 text-muted-foreground"
    />{/snippet}
  {#snippet trailing()}<StateBadge input={waiting} {lang} />{/snippet}
</RoomRow>
