<script lang="ts">
  import InboxList from "../../features/room-sidebar/InboxList.svelte";
  import ThreadInbox from "../../features/application/ThreadInbox.svelte";
  import { cn } from "../../lib/studio/cn";
  import { galleryPage, noop } from "./fixture";
  import { ME, rowEnds } from "./rowEnd";
  // The one slot at the end of a thread row (RowEnd), in the two real lists with the same threads: a room's
  // (InboxList) and the Inbox's (ThreadInbox). A mention and an agent's question also say what they ask, in the last
  // line's place (threadAsk.ts). `dev/gallery.html?probe=row-end&theme=dark&lang=en`. The room layout
  // browser suite compares the two lists here. `only=room` or `only=inbox`: one list at the page's width (a phone).
  const { params, language: lang, t } = galleryPage();
  const only = params.get("only");
  const { room, rows, vb, ago, name } = rowEnds(t);
  const none = () => null;
  let filterRoom = $state.raw<HTMLElement>();
  // The room's list opens on Pra você; "Todas" has the done threads too.
  $effect(() => {
    filterRoom
      ?.querySelector<HTMLButtonElement>('[data-list-pill="all"]')
      ?.click();
  });
</script>

<main
  data-row-end-probe
  class={cn(
    "min-h-screen bg-sidebar font-sans text-sidebar-foreground max-md:bg-background",
    !only && "flex w-max gap-4 p-4",
  )}
>
  {#if only !== "inbox"}<section
      bind:this={filterRoom}
      data-row-end-list="room"
      class={cn("flex flex-col", only ? "w-full" : "h-[760px] w-72 shrink-0")}
    >
      <InboxList {room} thread="selected" {vb} {lang} onopen={noop} />
    </section>{/if}
  {#if only !== "room"}<section
      data-row-end-list="inbox"
      class={only ? "w-full" : "w-72 shrink-0"}
    >
      <ThreadInbox
        {rows}
        me={ME}
        selected="fixture/selected"
        {t}
        {ago}
        {name}
        avatarVersion={none}
        onopen={noop}
        empty=""
        roomIcon={none}
        {lang}
        keys
      />
    </section>{/if}
</main>
