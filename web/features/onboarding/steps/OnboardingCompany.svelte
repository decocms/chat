<script lang="ts">
  import Input from "../../../lib/studio/Input.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import { matchingRooms, ROOM_SEARCH_FROM } from "../model";
  import OnboardingRoom from "./OnboardingRoom.svelte";
  import type { OnboardingSession, OnboardingState } from "../session";
  /** The rooms of your company, with a search when they are many. */
  let {
    owner,
    view,
    rooms,
    lang,
  }: {
    owner: OnboardingSession;
    view: OnboardingState;
    rooms: NonNullable<OnboardingState["rooms"]>;
    lang: "pt" | "en";
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const shown = $derived(matchingRooms(rooms, view.search));
  const many = () => rooms.length >= ROOM_SEARCH_FROM;
  const noneText = () =>
    t("Nenhuma sala com “{q}”.", { q: view.search.trim() });
  const search = (event: Event & { currentTarget: HTMLInputElement }) =>
    owner.editSearch(event.currentTarget.value);
  const join = (id: string) => void owner.join(id);
</script>

{#if many()}<Input
    class="mt-4 shrink-0"
    value={view.search}
    oninput={search}
    placeholder={t("Buscar sala")}
    aria-label={t("Buscar sala")}
  />{/if}
{#if shown.length}<ul
    data-onboarding-rooms
    class="m-0 mt-1 flex min-h-0 max-h-130 list-none flex-col gap-1 overflow-y-auto overscroll-contain -mx-1 px-1 py-4 [mask-image:linear-gradient(to_bottom,transparent,black_1rem,black_calc(100%-1rem),transparent)]"
  >
    {#each shown as room (room.id)}<OnboardingRoom
        {room}
        joined={view.joins[room.id]}
        {lang}
        onjoin={join}
      />{/each}
  </ul>{:else}<p class="m-0 py-6 text-xs text-muted-foreground">
    {noneText()}
  </p>{/if}
