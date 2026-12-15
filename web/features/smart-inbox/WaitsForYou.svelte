<script lang="ts">
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { homeText, type HomeLanguage } from "../home/copy";
  import {
    homeWaitText,
    roomIcon,
    targetHref,
    waitTarget,
    type RoomTarget,
    type Wait,
  } from "../home/model";
  import type { PersonalSession } from "../home/personal";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { waitsByAction } from "./groups";
  /**
   * "Precisa de você" in the smart Inbox's doc "Hoje" (approved mock v5): what waits for you across your rooms, one line
   * per item, the most urgent kind first (reply, approve, review, decide): the room's icon, the thread (or the room),
   * and what you do, in a word. The line opens the thread. Drawn from the /api/me that the app already has. Not read
   * yet, read and empty, and failed look different: a failed read never says "nothing".
   */
  let {
    personal,
    lang,
    ago,
    onnavigate,
  }: {
    personal: PersonalSession;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
  const view = $derived(personal.state);
  const me = $derived($view.me);
  const items = $derived(
    waitsByAction(me?.waits ?? []).flatMap((group) =>
      group.waits.map((wait) => ({ wait, label: group.label })),
    ),
  );
  const icons = $derived(
    new Map((me?.books ?? []).map((room) => [room.id, roomIcon(room)])),
  );
  /** Older than a day: its age shows in red ("atrasado"). */
  const LATE_MS = 864e5;
  function open(event: MouseEvent, wait: Wait) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (
      event.currentTarget instanceof Element &&
      event.currentTarget.isConnected
    )
      onnavigate(waitTarget(wait));
  }
</script>

<section
  data-waits-for-you
  aria-label={homeText(lang, "smartNeedsYou")}
  aria-busy={!me && !$view.error}
  class="flex flex-col gap-2 font-sans text-sm text-foreground"
>
  <h2 class="m-0 text-sm font-semibold">{homeText(lang, "smartNeedsYou")}</h2>
  {#if $view.error}<ErrorState
      compact
      title={homeText(lang, "waitsForYouFailed")}
      onretry={() => void personal.refresh()}
      retryLabel={homeText(lang, "retry")}
    />{/if}
  {#if me}
    {#if items.length}<ul
        class="m-0 flex list-none flex-col divide-y divide-border overflow-hidden rounded-surface border border-border bg-card p-0"
      >
        {#each items as { wait, label } (wait.book_id + ":" + wait.ref)}{@const late =
            Date.now() - wait.ts > LATE_MS}
          <li data-wait={wait.ref} data-late={late || undefined}>
            <a
              href={targetHref(waitTarget(wait))}
              title={`${homeWaitText(wait, lang)} · ${ago(wait.ts)}`}
              class="flex h-10 min-w-0 items-center gap-2.5 px-3 text-foreground no-underline hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              onclick={(event) => open(event, wait)}
              ><RoomAvatar
                title={wait.room}
                icon={icons.get(wait.book_id) ?? null}
                {lang}
                size="2xs"
                surface="background"
              /><span class="min-w-0 flex-1 truncate"
                >{wait.topic || wait.room}</span
              ><span
                class={cn(
                  "shrink-0 text-xs lowercase",
                  late ? "text-destructive" : "text-muted-foreground",
                )}>{homeText(lang, label)}</span
              ></a
            >
          </li>{/each}
      </ul>{:else if !$view.error}<p
        data-waits-empty
        class="m-0 text-muted-foreground"
      >
        {homeText(lang, "waitsForYouEmpty")}
      </p>{/if}
  {:else if !$view.error}<Skeleton class="h-10 w-full" /><Skeleton
      class="h-10 w-full"
    />{/if}
</section>
