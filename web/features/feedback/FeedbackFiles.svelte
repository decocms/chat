<script lang="ts">
  import { FEEDBACK_FILES_MAX } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { FeedbackCopy } from "./copy";
  import FeedbackAttachment from "./FeedbackAttachment.svelte";
  import type { Attachment } from "./report.svelte";

  /** Prints and videos: a button while there are none, then a "+" tile after the thumbnails (Slack, Linear, Notion). */
  let {
    files,
    disabled,
    onattach,
    ondetach,
    t,
  }: {
    files: readonly Attachment[];
    disabled: boolean;
    onattach: (list: FileList | null) => void;
    ondetach: (key: string) => void;
    t: FeedbackCopy;
  } = $props();
  let picker = $state.raw<HTMLInputElement | null>(null);
  const pick = () => picker?.click();
  function choose(event: Event & { currentTarget: HTMLInputElement }) {
    onattach(event.currentTarget.files);
    // So the same file can come again.
    event.currentTarget.value = "";
  }
</script>

<input
  bind:this={picker}
  type="file"
  accept="image/*,video/*"
  multiple
  class="hidden"
  aria-label={t.attach}
  data-feedback-file
  onchange={choose}
/>
{#if files.length}
  <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
    {#each files as file (file.key)}
      <FeedbackAttachment {file} removeLabel={t.remove} onremove={ondetach} />
    {/each}
    {#if files.length < FEEDBACK_FILES_MAX}
      <li>
        <button
          type="button"
          class="flex size-16 cursor-pointer items-center justify-center rounded-lg border border-dashed border-muted-foreground/50 text-muted-foreground transition-colors hover:border-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"
          aria-label={t.attachMore}
          title={t.attachMore}
          {disabled}
          onclick={pick}
          data-feedback-add><Icon icon="plus" class="size-5" /></button
        >
      </li>
    {/if}
  </ul>
{:else}
  <div class="flex flex-wrap items-center gap-2">
    <Button type="button" variant="outline" size="sm" {disabled} onclick={pick}
      ><Icon icon="paperclip" />{t.attach}</Button
    >
    <span class="text-xs text-muted-foreground">{t.attachHint}</span>
  </div>
{/if}
