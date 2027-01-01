<script lang="ts">
  import {
    BROADCAST_DAY_MAX,
    BROADCAST_MAX_PEOPLE,
  } from "../../../shared/broadcast";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import BroadcastExcluded from "./BroadcastExcluded.svelte";
  import BroadcastRecipientRow from "./BroadcastRecipientRow.svelte";
  import type { BroadcastDraft } from "./draft.svelte";
  import type { BroadcastRoom, Copy } from "./model";
  import type { BroadcastPreview } from "./preview.svelte";
  import { countText, limitsText, moreText, overText } from "./words";

  /** "Quem recebe": the count, each person with why they are in it, and who is left out and why. */
  let {
    draft,
    preview,
    rooms,
    t,
  }: {
    draft: BroadcastDraft;
    preview: BroadcastPreview;
    rooms: readonly BroadcastRoom[];
    t: Copy;
  } = $props();
  const nameRooms = () => rooms.concat(draft.audience.rooms);
</script>

<section
  data-broadcast-preview
  aria-label={t("Quem recebe")}
  aria-busy={preview.busy || undefined}
  class="flex min-h-0 flex-col gap-2 border-t border-border pt-3"
>
  <div class="flex items-center gap-2">
    <h3 class="m-0 flex-1 text-sm font-medium" data-broadcast-count>
      {#if draft.empty}{t(
          "Ninguém escolhido ainda",
        )}{:else if preview.result}{countText(
          preview.count,
          t,
        )}{:else}&nbsp;{/if}
    </h3>
    {#if preview.busy}<Spinner class="size-4" />{/if}
  </div>
  <p class="m-0 text-xs text-muted-foreground">
    {limitsText(BROADCAST_MAX_PEOPLE, BROADCAST_DAY_MAX, t)}
  </p>
  {#if preview.error}<p
      role="alert"
      class="m-0 text-xs text-destructive-text"
      data-broadcast-error
    >
      {preview.error}
    </p>{/if}
  {#if preview.over}<p role="alert" class="m-0 text-xs text-destructive-text">
      {overText(preview.count, BROADCAST_MAX_PEOPLE, t)}
    </p>{/if}
  {#if preview.result?.recipients.length}<ul
      data-broadcast-recipients
      class="m-0 flex max-h-64 list-none flex-col gap-0.5 overflow-y-auto p-0"
    >
      {#each preview.result.recipients as person (person.email)}
        <BroadcastRecipientRow
          {person}
          rooms={nameRooms()}
          onexclude={draft.exclude}
          {t}
        />
      {/each}
      {#if preview.result.count > preview.result.recipients.length}<li
          class="px-2 py-1 text-xs text-muted-foreground"
        >
          {moreText(preview.result, t)}
        </li>{/if}
    </ul>{/if}
  {#if preview.result}<BroadcastExcluded
      preview={preview.result}
      onrestore={draft.restore}
      {t}
    />{/if}
</section>
