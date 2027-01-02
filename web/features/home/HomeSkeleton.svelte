<script lang="ts">
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { COMPOSER_BOX, COMPOSER_ROW } from "../composer/shape";
  import { homeText, type HomeLanguage } from "./copy";
  import {
    HOME_BAR,
    HOME_FAB,
    HOME_FAB_OVER_TABS,
    HOME_HEAD,
    HOME_SEARCH,
  } from "./shape";
  // The home's one loading state: the headline and the ask box as bars. The
  // shell draws it with `page` while the home's own module loads (an empty
  // square where the cube goes), and the home keeps the same bars until your
  // account answers, so nothing moves between the two.
  // A phone gets the list instead (`chats`, or `page` on a phone): only the search on top, rows, and the floating +
  // over the foot bar, as HomePanel draws them (home/shape.ts); the foot bar is the shell's real PhoneTabs, drawn
  // while your account loads too (Gimenes, df22340d msg 3437). No title: the loaded home has none.
  let {
    label,
    lang,
    page = false,
    chats = false,
    pill = false,
  }: {
    label: string;
    lang: HomeLanguage;
    page?: boolean;
    chats?: boolean;
    /** The phone's bar has the search and the + (HomeBridge `pill`). */
    pill?: boolean;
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

<!-- HomePanel's phone list: the search, the rows and the floating +, at their places. -->
{#snippet list(only: string)}<main
    aria-busy="true"
    data-home-layout="chats"
    data-home-skeleton
    class={[
      "min-h-full bg-background px-2 pb-[calc(9rem+env(safe-area-inset-bottom))] font-sans text-base leading-6 text-foreground",
      only,
    ]}
  >
    <div role="status" aria-label={label}>
      {#if pill}<div aria-hidden="true" class={HOME_HEAD}>
          <Skeleton class="mb-1 h-5 w-20" />
        </div>{:else}<div aria-hidden="true" class={HOME_BAR}>
          <div data-home-search-skeleton class={HOME_SEARCH}>
            <Icon icon="search-md" class="size-5 shrink-0" /><span
              class="min-w-0 truncate"
              >{homeText(lang, "searchPlaceholder")}</span
            >
          </div>
        </div>{/if}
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
      {#if !pill}<div
          aria-hidden="true"
          data-home-fab-skeleton
          class={[HOME_FAB, HOME_FAB_OVER_TABS]}
        >
          <Skeleton class="size-14 rounded-full" />
        </div>{/if}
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
