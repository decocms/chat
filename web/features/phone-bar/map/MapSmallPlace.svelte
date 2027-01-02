<script lang="ts" module>
  import { cn } from "../../../lib/studio/cn";
  import { MAP_PILL } from "./look";
  const PLACE = cn(MAP_PILL, "aria-[current=page]:bg-accent");
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { launcherTint } from "../../room-shell/sidePanel";
  import type { MapPlace } from "../model";
  import MapMark from "./MapMark.svelte";
  /** Another place of the room, under the tiles. */
  let {
    t,
    place,
    onpick,
  }: { t: Translate; place: MapPlace; onpick(id: MapPlace["id"]): void } =
    $props();
  const pick = () => onpick(place.id);
  const tint = () => {
    const { id } = place;
    if (id === "threads" || id === "chat" || id === "new" || id === "call")
      return "";
    return id === "search"
      ? "bg-muted text-muted-foreground"
      : launcherTint(id);
  };
</script>

<Button
  variant="ghost"
  data-phone-map-place={place.id}
  aria-current={place.current ? "page" : undefined}
  class={PLACE}
  onclick={pick}
  ><span
    class={[
      "flex size-6 shrink-0 items-center justify-center rounded-md",
      tint(),
    ]}><Icon icon={place.icon} size={14} class="size-3.5" /></span
  ><span class="min-w-0 truncate">{place.label}</span
  >{#if place.current}<MapMark {t} />{:else if place.count}<span
      class="text-xs text-muted-foreground tabular-nums">{place.count}</span
    >{/if}</Button
>
