<script lang="ts" module>
  import type { ComposerProps } from "../types";
  const PLACE: Record<NonNullable<ComposerProps["suggestions"]>, string> = {
    below:
      "order-last max-h-48 w-full overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-edge-raised",
    panel:
      "absolute bottom-full left-3 z-20 mb-2 max-h-64 max-w-[calc(100%-1.5rem)] overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-edge-raised",
    field:
      "absolute bottom-full left-3 z-20 max-h-64 max-w-[calc(100%-1.5rem)] overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-edge-raised",
  };
</script>

<script lang="ts">
  import MentionOptions from "../MentionOptions.svelte";
  import type { RoomPick } from "../model";
  import PlaceLabel from "./PlaceLabel.svelte";
  import SuggestionRow from "./SuggestionRow.svelte";
  import type { Suggestions } from "./suggestions.svelte";
  /** The list over the field, for the sign that you typed: @, # or :. */
  let {
    suggest,
    uid,
    place,
    vb,
    room,
  }: {
    suggest: Suggestions;
    /** Each row's id is `${uid}-mention-${index}`, for the field's aria-activedescendant. */
    uid: string;
    place: NonNullable<ComposerProps["suggestions"]>;
    vb: ComposerProps["vb"];
    room: string;
  } = $props();
  const label = () => {
    if (suggest.emojis) return vb.t("Emoji");
    return suggest.places ? vb.t("Mencionar sala") : vb.t("Mencionar");
  };
  const placeId = (item: RoomPick) =>
    item.kind === "room" ? item.id : `${room}?t=${item.id}`;
</script>

<div
  id={`${uid}-mentions`}
  role="listbox"
  aria-label={label()}
  data-composer-suggestions={place}
  class={PLACE[place]}
>
  {#if suggest.emojis}{#each suggest.emojis.items as item, index (item.emoji)}<SuggestionRow
        id={`${uid}-mention-${index}`}
        {index}
        selected={suggest.selected === index}
        data-emoji-pick={item.emoji}
        onchoose={suggest.choose}
        ><span aria-hidden="true" class="w-6 text-center text-lg"
          >{item.emoji}</span
        ><span class="text-muted-foreground">:{item.name}:</span></SuggestionRow
      >{/each}{:else if suggest.places}{#each suggest.places.items as item, index (item.url)}<SuggestionRow
        id={`${uid}-mention-${index}`}
        {index}
        selected={suggest.selected === index}
        data-room-pick={placeId(item)}
        class="min-w-56"
        onchoose={suggest.choose}><PlaceLabel place={item} /></SuggestionRow
      >{/each}{:else if suggest.mentions}<MentionOptions
      items={suggest.mentions.items}
      selected={suggest.selected}
      idPrefix={`${uid}-mention`}
      {vb}
      {room}
      onchoose={suggest.choose}
    />{/if}
</div>
