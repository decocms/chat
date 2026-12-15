<script lang="ts" module>
  import {
    KBD_CLASS as KBD,
    altShortcut as ALT_KEY,
  } from "../app-navigation/shortcut";
</script>

<script lang="ts">
  // Pamela's notice (Gimenes, Inbox v3): the desktop Home's page while nothing is open beside the sidebar. The
  // cube, the date line, a short title and one sentence about the threads unread for you (notice.ts), a quiet line
  // and the list's keys. A thread's title in the sentence opens it, as its row does.
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import VibeCube from "../home/VibeCube.svelte";
  import { notice, noticeDate, noticeDay, noticeSky } from "./notice";
  import type { NoticeCopy } from "./notice";
  import type { ThreadInboxRow } from "./threadInbox";
  let {
    rows,
    loading = false,
    t,
    locale,
    now,
    onopen,
  }: {
    /** The Inbox's rows, in the list's order. */
    rows: readonly ThreadInboxRow[];
    /** The list's first page is on its way: no title yet (it must not say "sem novidades" for a moment). */
    loading?: boolean;
    t: NoticeCopy;
    locale: string;
    /** The device's clock (ms): the date line and the day in the title. */
    now: number;
    onopen: (row: ThreadInboxRow) => void;
  } = $props();
  const date = $derived(new Date(now));
  const sky = $derived(noticeSky(date.getHours()));
  const text = $derived(notice(rows, noticeDay(date, locale), t));
  const byKey = (key: string) => rows.find((row) => row.key === key);
</script>

<section
  data-home-notice
  data-unread={text.unread}
  aria-label={t("Caixa de entrada")}
  class="flex h-full min-h-0 items-center overflow-auto rounded-r-surface bg-linear-to-b from-brand-yellow-tint/50 to-background to-45% py-14 pr-10 pl-20 font-sans text-foreground"
>
  <div class="flex w-full max-w-[520px] flex-col">
    <span
      data-notice-cube
      class="mb-6 grid size-13 place-items-center rounded-2xl bg-brand-lime-tint shadow-edge"
      ><VibeCube size="base" /></span
    >
    <p
      data-notice-date
      class="m-0 flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Icon
        icon={sky}
        size={16}
        class={cn(
          "shrink-0",
          sky === "sun" ? "text-brand-yellow-dark" : "text-brand-purple-text",
        )}
      />{noticeDate(date, locale)}
    </p>
    {#if !loading}<h1
        data-notice-title
        class="m-0 mt-1.5 text-[2rem] leading-10 font-medium tracking-tight text-balance"
      >
        {text.title}
      </h1>
      <p
        data-notice-sentence
        class="m-0 mt-3 text-[17px] leading-7 text-pretty text-foreground/85"
      >
        {#each text.sentence as part, index (index)}{#if part.key}{@const key =
              part.key}<button
              type="button"
              data-notice-thread={key}
              class="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-foreground underline decoration-border decoration-1 underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring"
              onclick={() => {
                const row = byKey(key);
                if (row) onopen(row);
              }}>{part.text}</button
            >{:else}{part.text}{/if}{/each}
      </p>
      <p data-notice-quiet class="m-0 mt-5 text-sm text-muted-foreground">
        {text.quiet}
      </p>{/if}
    <p
      data-notice-keys
      aria-hidden="true"
      class="m-0 mt-14 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
    >
      <span class="flex items-center gap-1"
        ><kbd class={KBD}>J</kbd><kbd class={KBD}>K</kbd>{t(
          "anda na lista",
        )}</span
      ><span class="flex items-center gap-1"
        ><kbd class={KBD}>↵</kbd>{t("abre")}</span
      ><span class="flex items-center gap-1"
        ><kbd class={KBD}>{ALT_KEY}↓</kbd><kbd class={KBD}>{ALT_KEY}↑</kbd>{t(
          "próxima/anterior",
        )}</span
      ><span class="flex items-center gap-1"
        ><kbd class={KBD}>Esc</kbd>{t("volta pra cá")}</span
      >
    </p>
  </div>
</section>
