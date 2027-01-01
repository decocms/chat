<script lang="ts">
  import { fetchProfile } from "./api";
  import CardAction from "./CardAction.svelte";
  import type { CardSubject } from "./cardPopover";
  import { profileText, type ProfileLang } from "./copy";
  import ProfileCard from "./ProfileCard.svelte";
  import ProfileSheetSkeleton from "./ProfileSheetSkeleton.svelte";

  /** A person's card in the drawer or the popover, with "Mandar mensagem" when you can. */
  let {
    subject,
    lang,
    sheet,
    onleave,
  }: {
    subject: CardSubject;
    lang: ProfileLang;
    sheet: boolean;
    /** Closes the card before it takes you elsewhere. */
    onleave: () => void;
  } = $props();
  function dm() {
    onleave();
    subject.ondm?.(subject.email);
  }
</script>

{#await fetchProfile(subject.email)}{#if sheet}<ProfileSheetSkeleton
    />{:else}<div
      data-card-skeleton
      class="aspect-[5/7] w-full animate-pulse rounded-3xl bg-popover motion-reduce:animate-none"
    ></div>{/if}{:then p}{#if p}<ProfileCard
      profile={p}
      {lang}
      {sheet}
    />{/if}{/await}
{#if subject.ondm}<CardAction
    {sheet}
    data-card-dm={subject.email}
    text={profileText(lang, "dm")}
    onclick={dm}
  />{/if}
