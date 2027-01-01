<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconCopy } from "./iconDialog";
  import { iconIdeas } from "./iconIdeas";
  import type { IconPick } from "./iconPick.svelte";
  import RoomIconIdea from "./RoomIconIdea.svelte";

  /** Three ideas the app draws itself, and "Gerar outras". */
  let {
    title,
    tint,
    busy,
    pick,
    t,
  }: {
    title: string;
    /** The room's color: the first idea's initials use it. */
    tint: string | null | undefined;
    busy: boolean;
    pick: IconPick;
    t: IconCopy;
  } = $props();
  const ids = $props.id();
  const ideas = $derived(iconIdeas(title, tint, pick.round));
</script>

<div class="space-y-2">
  <p class="m-0 text-xs font-medium text-muted-foreground">
    {t("Ideias pra esta sala")}
  </p>
  <div data-room-icon-ideas class="grid grid-cols-4 gap-2">
    {#each ideas as idea, at (pick.ideaKey(idea, at))}
      <RoomIconIdea {idea} {at} {busy} {pick} {t} />
    {/each}
    <button
      type="button"
      data-room-icon-more
      aria-labelledby={`${ids}-more`}
      disabled={busy}
      class="flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-1 py-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      onclick={pick.nextIdeas}
      ><span class="grid size-12 place-items-center"
        ><Icon icon="refresh-cw-01" size={20} /></span
      ><span id={`${ids}-more`} class="max-w-full text-center leading-tight"
        >{t("Gerar outras")}</span
      ></button
    >
  </div>
</div>
