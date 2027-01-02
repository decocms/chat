<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";

  const backLook = buttonVariants({ variant: "outline" });
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import type { HomeBridge } from "./types";
  import ArchivedLists from "./archived/ArchivedLists.svelte";
  import { createArchivedSession } from "./session";
  import { homeText } from "./copy";
  import { opensElsewhere } from "./link";
  let { personal, lang, ago, onnavigate, onhome }: HomeBridge = $props();
  const session = untrack(() => createArchivedSession(personal)),
    view = session.state;
  const follow = () => session.follow();
  $effect(() => untrack(follow));
  const restore = (roomId: string) => void session.restore(roomId);
  const retry = () => void session.load();
  const back = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (!event.currentTarget.isConnected || opensElsewhere(event)) return;
    event.preventDefault();
    onhome();
  };
</script>

<svelte:head
  ><title>{homeText(lang, "archivedRooms")} · deco.chat</title></svelte:head
>
<main
  data-view="archived"
  class="min-h-dvh md:min-h-full bg-background p-4 font-sans text-sm leading-6 text-foreground md:p-8"
>
  <div class="mx-auto max-w-5xl space-y-6">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <Heading level={1} class="m-0 text-2xl font-semibold"
          >{homeText(lang, "archivedRooms")}</Heading
        >
        <p class="m-0 text-muted-foreground">
          {homeText(lang, "archivedRoomsHelp")}
        </p>
      </div>
      <a href="/" class={backLook} onclick={back}>{homeText(lang, "back")}</a>
    </header>
    <ArchivedLists
      archived={view.current}
      me={personal.state.current.me?.email}
      {lang}
      {ago}
      {onnavigate}
      onrestore={restore}
      onretry={retry}
    />
  </div>
</main>
