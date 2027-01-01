<script lang="ts">
  import type { OrgRoom } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import RailButton from "../RailButton.svelte";
  import CompanyRowButton from "./CompanyRowButton.svelte";
  import { newRooms, newRoomsLabel, seeAll } from "./words";
  /** The button of "Salas da empresa": on the rail, round on a phone's bar, or a row of the phone home. A dot when a
   *  room is new. */
  let {
    kind,
    rooms,
    lang,
    side,
    wiring,
  }: {
    kind: "rail" | "phone" | "row";
    rooms: readonly OrgRoom[];
    lang: HomeLanguage;
    /** Where the rail's tooltip opens. */
    side: "right" | "top";
    /** What opens the list from it: the popover's attributes and handlers, or the sheet's. */
    wiring: Record<string, unknown>;
  } = $props();
  const fresh = $derived(newRooms(rooms));
  const label = $derived(newRoomsLabel(fresh, lang));
</script>

<!-- The dot: the app's notification red (Count, bg-destructive), solid, ringed in the surface it sits on, at the button's top-right corner. -->
{#snippet dot(ring: string)}{#if fresh}<span
      aria-hidden="true"
      data-company-rooms-dot
      class="pointer-events-none absolute top-0.5 right-0.5 size-2.5 rounded-full bg-destructive ring-2 {ring}"
    ></span>{/if}{/snippet}

{#if kind === "row"}<CompanyRowButton
    {...wiring}
    {label}
    title={homeText(lang, "companyRooms")}
    sub={seeAll(rooms.length, lang)}
    data-new={fresh || undefined}
    >{@render dot("ring-background")}</CompanyRowButton
  >{:else if kind === "phone"}<Button
    {...wiring}
    variant="secondary"
    data-company-rooms-button
    data-new={fresh || undefined}
    aria-label={label}
    class="relative size-10 shrink-0 rounded-full p-0"
    ><Icon icon="grid-01" class="size-5" />{@render dot(
      "ring-background",
    )}</Button
  >{:else}<RailButton
    {...wiring}
    icon="grid-01"
    {label}
    {side}
    data-company-rooms-button
    data-new={fresh || undefined}
  >
    {#snippet badge()}{@render dot("ring-sidebar")}{/snippet}
  </RailButton>{/if}
