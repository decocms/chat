<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import type { IconCopy } from "./iconDialog";
  import type { IconIdea } from "./iconIdeas";
  import IconIdeaTile from "./IconIdeaTile.svelte";
  import type { IconPick } from "./iconPick.svelte";

  /** One idea: a click picks it for the preview. */
  let {
    idea,
    at,
    busy,
    pick,
    t,
  }: {
    idea: IconIdea;
    at: number;
    busy: boolean;
    pick: IconPick;
    t: IconCopy;
  } = $props();
  const ids = $props.id();
  const chosen = () => pick.picked?.key === pick.ideaKey(idea, at);
  const choose = () => pick.pickIdea(idea, at);
</script>

<button
  type="button"
  data-room-icon-idea={idea.kind}
  aria-labelledby={`${ids}-name`}
  aria-pressed={chosen()}
  disabled={busy}
  class={cn(
    "flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-transparent bg-muted px-1 py-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
    chosen() && "border-foreground bg-accent",
  )}
  onclick={choose}
  ><IconIdeaTile {idea} /><span
    id={`${ids}-name`}
    class="max-w-full text-center leading-tight"
    >{idea.kind === "emoji" ? t("Emoji") : t("Iniciais")}</span
  ></button
>
