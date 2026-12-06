<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import RichContent from "../rich-text/RichContent.svelte";
  import type { RichActions } from "../rich-text/types";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { GUIDE, guideRoom } from "./guide";
  /**
   * The guide's page: the welcome text (the virtual room's doc) or one
   * chapter (an epic's doc), read-only, with the next chapter at its end.
   */
  let {
    lang,
    me,
    chapter,
    onopen,
  }: {
    lang: HomeLanguage;
    me: string;
    /** The open chapter's slug, "" for the welcome page. */
    chapter: string;
    onopen: (slug: string) => void;
  } = $props();
  const index = $derived(GUIDE.chapters.findIndex((c) => c.slug === chapter));
  const open = $derived(index < 0 ? null : GUIDE.chapters[index]!);
  const next = $derived(GUIDE.chapters[index + 1] ?? null);
  const room = $derived(guideRoom(me));
  // Read-only: no message, file or thread of a room to go to.
  const actions: RichActions = { navigate: () => {}, openFile: () => {} };
  // Another chapter opens at its top (not on the first load: the page already starts there).
  let top = $state<HTMLElement | null>(null),
    shown: string | undefined;
  $effect(() => {
    if (shown !== undefined && shown !== chapter)
      top?.scrollIntoView({ block: "start" });
    shown = chapter;
  });
</script>

<svelte:head
  ><title>{open ? `${open.title} · ` : ""}{homeText(lang, "guide")}</title
  ></svelte:head
>
<main
  data-view="guide"
  class="min-h-dvh bg-background p-4 font-sans text-sm leading-6 text-foreground md:min-h-full md:p-8"
>
  <article
    bind:this={top}
    class="mx-auto max-w-3xl scroll-mt-24 space-y-6 md:scroll-mt-8"
  >
    {#if !open}<header class="flex items-center gap-3">
        <span
          class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"
          ><Icon icon="book-open-01" size={20} /></span
        >
        <div class="min-w-0">
          <Heading level={1} class="m-0 text-2xl font-semibold"
            >{homeText(lang, "guide")}</Heading
          >
          <p class="m-0 text-muted-foreground">{homeText(lang, "guideNote")}</p>
        </div>
      </header>{/if}
    <RichContent text={open ? open.md : GUIDE.home} {room} {actions} />
    {#if next}<a
        href={`/guide#${next.slug}`}
        class={buttonVariants({ variant: "outline" })}
        onclick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          onopen(next.slug);
        }}
        ><Icon icon="file-02" size={16} />{next.title}<Icon
          icon="arrow-right"
          size={16}
        /></a
      >{/if}
  </article>
</main>
