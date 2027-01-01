<script lang="ts">
  import type { RecordSong } from "../../../../shared/schemas";
  import { songLink } from "../holdMusic";
  import type { Translate } from "../../../lib/translate";

  /** The song and who made it, or that I am alone here while the first one comes. */
  let {
    song,
    compact,
    t,
  }: { song: RecordSong | null; compact: boolean; t: Translate } = $props();
</script>

<span class="grid min-w-0 flex-1 gap-0.5 leading-tight">
  {#if song}<a
      data-hold-music-title
      href={songLink(song)}
      target="_blank"
      rel="noopener"
      title={t("Ouvir no deco.records")}
      class="truncate text-sm font-medium text-call-foreground no-underline hover:underline"
      >{song.title}</a
    >{#if !compact}<span class="truncate text-xs text-call-muted-foreground"
        >deco.records · {song.artist}</span
      >{/if}{:else}<span class="truncate text-sm font-medium"
      >{t("Só você na call")}</span
    >{#if !compact}<span class="truncate text-xs text-call-muted-foreground"
        >{t("Já já toca uma do deco.records")}</span
      >{/if}{/if}
</span>
