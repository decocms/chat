<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import { NOTHING_HERE } from "../waits/model";
  import { homeText, type HomeLanguage } from "../home/copy";
  import HomeRow from "../app-navigation/HomeRow.svelte";
  import RoomRow from "../app-navigation/RoomRow.svelte";
  import { GUIDE } from "./guide";
  /**
   * The guide's sidebar, built like a room's (and like SettingsNav): the
   * guide's mark and name in the header, Home, then the welcome page (the
   * room's doc) and one row per chapter (its epics), each with the Doc icon.
   */
  let {
    lang,
    chapter,
    onhome,
    onopen,
  }: {
    lang: HomeLanguage;
    /** The open chapter's slug, "" for the welcome page. */
    chapter: string;
    onhome: () => void;
    onopen: (slug: string) => void;
  } = $props();
</script>

<nav
  data-guide-nav
  aria-label={homeText(lang, "guide")}
  class="flex min-h-0 flex-col gap-3 font-sans text-sm leading-5"
>
  <SidebarHeader class="md:pr-2 md:pl-2"
    ><span
      class="grid size-7 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"
      ><Icon icon="book-open-01" size={16} /></span
    >
    <h2 class="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
      {homeText(lang, "guide")}
    </h2></SidebarHeader
  >
  <ul class="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto p-0">
    <li><HomeRow selected={false} waiting={NOTHING_HERE} {lang} {onhome} /></li>
    <li>
      <RoomRow
        href="/guide"
        label={homeText(lang, "guideWelcome")}
        selected={!chapter}
        onopen={() => onopen("")}
      >
        {#snippet leading()}<Icon
            icon="book-open-01"
            size={16}
            class="shrink-0 text-muted-foreground"
          />{/snippet}
      </RoomRow>
    </li>
    {#each GUIDE.chapters as c (c.slug)}<li>
        <RoomRow
          href={`/guide#${c.slug}`}
          label={c.title}
          selected={chapter === c.slug}
          onopen={() => onopen(c.slug)}
        >
          {#snippet leading()}<Icon
              icon="file-02"
              size={16}
              class="shrink-0 text-muted-foreground"
            />{/snippet}
        </RoomRow>
      </li>{/each}
  </ul>
</nav>
