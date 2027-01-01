<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { MapPlace } from "../model";
  import MapMark from "./MapMark.svelte";
  /** A main place of the room, large. */
  let {
    t,
    place,
    onpick,
  }: { t: Translate; place: MapPlace; onpick(id: MapPlace["id"]): void } =
    $props();
  const pick = () => onpick(place.id);
</script>

<Button
  variant="ghost"
  data-phone-map-place={place.id}
  aria-current={place.current ? "page" : undefined}
  class="relative h-auto min-h-16 min-w-0 justify-start gap-[clamp(0.375rem,5vw-0.625rem,0.5rem)] rounded-xl bg-muted has-[>svg]:px-[clamp(0.375rem,10vw-1.625rem,0.625rem)] py-3 text-left text-[clamp(0.875rem,4.2vw,1rem)] whitespace-normal aria-[current=page]:bg-accent"
  onclick={pick}
  ><Icon icon={place.icon} size={22} class="size-5.5" /><span
    class="min-w-0 flex-1 break-words">{place.label}</span
  >{#if place.current}<!-- In the corner: "Chat da sala" has the line. --><span
      class="absolute top-1 right-1.5 [&>svg]:size-3.5"><MapMark {t} /></span
    >{:else if place.count}<span
      class="text-xs font-normal text-muted-foreground tabular-nums"
      >{place.count}</span
    >{/if}</Button
>
