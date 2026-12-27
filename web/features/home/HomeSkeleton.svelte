<script lang="ts">
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { COMPOSER_BOX, COMPOSER_ROW } from "../composer/shape";
  import { homeText, type HomeLanguage } from "./copy";
  import {
    HOME_BAR,
    HOME_LIST_TITLE,
    HOME_SEARCH,
    HOME_TOP_NEW,
  } from "./shape";
  // The home's one loading state: the headline and the ask box as bars. The
  // shell draws it with `page` while the home's own module loads (an empty
  // square where the cube goes), and the home keeps the same bars until your
  // account answers, so nothing moves between the two.
  // A phone gets the title, search and list at the same positions as the loaded home.
  let {
    label,
    lang,
    page = false,
    chats = false,
  }: {
    label: string;
    lang: HomeLanguage;
    page?: boolean;
    chats?: boolean;
  } = $props();
</script>

{#snippet bars()}<div role="status" aria-label={label}>
    <Skeleton class="mt-3 h-9 w-80 max-w-[70vw]" />
    <!-- The ask box is a ChatField: its shape comes from composer/shape.ts. -->
    <div
      class={[
        "mx-auto mt-7 w-[576px] max-w-[85vw]",
        COMPOSER_BOX,
        COMPOSER_ROW,
      ]}
    ></div>
  </div>{/snippet}

<!-- HomePanel's phone list, with the + in its top bar. -->
{#snippet list(only: string)}<main
    aria-busy="true"
    data-home-layout="chats"
    data-home-skeleton
    class={[
      "min-h-full bg-background px-2 pb-[calc(5rem+env(safe-area-inset-bottom))] font-sans text-base leading-6 text-foreground",
      only,
    ]}
  >
    <div role="status" aria-label={label}>
      <div aria-hidden="true" class={HOME_BAR}>
        <Skeleton class={HOME_TOP_NEW} data-home-fab-skeleton />
      </div>
      <div aria-hidden="true" class="pb-2">
        <div class={HOME_LIST_TITLE}><Skeleton class="h-9 w-28" /></div>
        <div data-home-search-skeleton class={HOME_SEARCH}>
          <Icon icon="search-md" class="size-5 shrink-0" /><span
            class="min-w-0 truncate">{homeText(lang, "searchPlaceholder")}</span
          >
        </div>
      </div>
      <div aria-hidden="true" class="flex items-center gap-2 px-2 py-1">
        <Skeleton class="h-9 w-20 rounded-full" />
        <Skeleton class="h-9 w-24 rounded-full" />
        <Skeleton class="h-9 w-16 rounded-full" />
      </div>
      <!-- The rows of ThreadInbox / ChatList: 64px, a 44px face, two lines. -->
      <div class="px-2">
        {#each ["h-4 w-40", "h-4 w-32", "h-4 w-44", "h-4 w-28", "h-4 w-36", "h-4 w-40", "h-4 w-32"] as name, index (index)}<div
            class="flex h-16 items-center gap-2.5 px-3"
          >
            <Skeleton class="size-11 shrink-0 rounded-full" />
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton class={name} />
              <Skeleton class="h-3.5 w-48 max-w-full" />
            </div>
          </div>{/each}
      </div>
    </div>
  </main>{/snippet}

{#if chats}{@render list("")}{:else if page}{@render list("md:hidden")}
  <main
    aria-busy="true"
    class="relative min-h-full bg-background font-sans text-sm leading-6 text-foreground max-md:hidden"
  >
    <div class="flex flex-col items-center px-4 pt-4 md:px-8">
      <section class="mt-[10vh] flex flex-col items-center max-md:mt-4">
        <div aria-hidden="true" class="size-[200px] max-md:size-[112px]"></div>
        {@render bars()}
      </section>
    </div>
  </main>{:else}{@render bars()}{/if}
