<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import RoomRow from "../RoomRow.svelte";
  /** The DMs you archived stay out of the list above; one row takes you to them in the Archive. */
  let {
    count,
    lang,
    onopen,
  }: { count: number; lang: HomeLanguage; onopen: () => void } = $props();
</script>

<li data-dm-archived class="mt-3">
  <RoomRow
    href="/archived"
    label={homeText(lang, "archivedDms")}
    faded
    {onopen}
  >
    {#snippet leading()}<Icon
        icon="archive"
        size={16}
        class="shrink-0 text-muted-foreground"
      />{/snippet}
    {#snippet trailing()}<span class="text-xs text-muted-foreground"
        >{count}</span
      >{/snippet}
  </RoomRow>
</li>
