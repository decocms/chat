<script lang="ts">
  import StateBadge from "../waits/StateBadge.svelte";
  import type { StateBadgeInput } from "../waits/badge";
  import type { HomeLanguage } from "./copy";
  /**
   * The end of a phone's chat row, as WhatsApp draws it: when, and under it the row's one StateBadge (waits/badge.ts):
   * what waits on you, else how many are unread. With something new the time is bolder.
   */
  let {
    time,
    badge = null,
    lang,
  }: {
    time: string | null;
    badge?: StateBadgeInput | null;
    lang: HomeLanguage;
  } = $props();
  const fresh = $derived(
    !!badge &&
      (!!badge.unread || !!badge.count || (badge.waits?.length ?? 0) > 0),
  );
</script>

<span
  data-chat-row-end
  class="flex shrink-0 flex-col items-end gap-1.5 self-start pt-0.5"
  >{#if time}<span
      class={[
        "text-base tabular-nums",
        fresh ? "font-semibold text-foreground" : "text-muted-foreground",
      ]}>{time}</span
    >{/if}{#if badge}<StateBadge input={badge} {lang} />{/if}</span
>
