<script lang="ts">
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import type { RoomTarget } from "../home/model";
  import type { PersonalSession } from "../home/personal";
  import WaitList from "../home/WaitList.svelte";
  import type { RoomsSession } from "../rooms/session";
  import { waitsByAction } from "./groups";
  /**
   * The top of the smart Inbox's doc: what waits for you across your rooms,
   * drawn from the /api/me that the app already has. Not read yet, read and
   * empty, and failed look different: a failed read never says "nothing".
   */
  let {
    personal,
    rooms,
    lang,
    ago,
    onnavigate,
  }: {
    personal: PersonalSession;
    rooms: RoomsSession;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
  const view = $derived(personal.state);
  const me = $derived($view.me);
  const groups = $derived(waitsByAction(me?.waits ?? []));
</script>

<section
  data-waits-for-you
  aria-label={homeText(lang, "waitsForYou")}
  aria-busy={!me && !$view.error}
  class="flex max-h-1/2 shrink-0 flex-col gap-2 overflow-auto border-b border-border p-4 font-sans text-sm text-foreground"
>
  <h2 class="m-0 text-sm font-semibold">{homeText(lang, "waitsForYou")}</h2>
  {#if $view.error}<ErrorState
      compact
      title={homeText(lang, "waitsForYouFailed")}
      onretry={() => void personal.refresh()}
      retryLabel={homeText(lang, "retry")}
    />{/if}
  {#if me}
    {#each groups as group (group.label)}<div data-waits-group={group.label}>
        <h3 class="m-0 pb-1 text-xs font-medium text-muted-foreground">
          {homeText(lang, group.label)} · {group.waits.length}
        </h3>
        <WaitList
          waits={group.waits}
          people={me}
          {rooms}
          {lang}
          {ago}
          {onnavigate}
        />
      </div>{:else}{#if !$view.error}<p
          data-waits-empty
          class="m-0 text-muted-foreground"
        >
          {homeText(lang, "waitsForYouEmpty")}
        </p>{/if}{/each}
  {:else if !$view.error}<Skeleton class="h-12 w-full" /><Skeleton
      class="h-12 w-full"
    />{/if}
</section>
