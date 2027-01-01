<script lang="ts">
  import { CARD_LINE } from "./card";
  import type { BotInfo } from "./botInfo";
  import { profileText, type ProfileLang } from "./copy";

  /** Who made the bot (a display name, never an email) and when. */
  let {
    load,
    lang,
  }: { load: () => Promise<BotInfo | null>; lang: ProfileLang } = $props();
  const createdBy = (who: string) => profileText(lang, "botCreatedBy", { who });
  const createdAt = (ms: number) =>
    profileText(lang, "botCreatedAt", {
      date: new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", {
        dateStyle: "medium",
      }).format(ms),
    });
</script>

{#await load() then info}{#if info}<div
      data-bot-info
      class="mt-3 flex w-full flex-col gap-1.5 text-left text-xs"
    >
      {#if info.by}<div
          data-bot-created-by
          class="flex min-w-0 items-center gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
        >
          <span class="min-w-0 truncate">{createdBy(info.by)}</span>
        </div>{/if}
      <span data-bot-created-at class={CARD_LINE}>{createdAt(info.at)}</span>
    </div>{/if}{/await}
