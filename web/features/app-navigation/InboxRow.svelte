<script lang="ts">
  import StateBadge from "../waits/StateBadge.svelte";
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
    /** The Inbox's red number (the state module's `badge(facts, "threads")`): the tray's StateBadge. */
    waiting: number;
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
  {#snippet trailing()}<StateBadge
      input={{ count: waiting }}
      {lang}
    />{/snippet}
</RoomRow>
