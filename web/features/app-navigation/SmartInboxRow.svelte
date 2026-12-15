<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { navRow } from "../../lib/components/navRow";
  import { homeText, type HomeLanguage } from "../home/copy";
  /** Your smart Inbox under your Inbox (flag smart_inbox). A button, not a link: the first click makes the room. */
  let { lang, onopen }: { lang: HomeLanguage; onopen: () => Promise<void> } =
    $props();
  let opening = $state(false),
    failed = $state(false);
  async function open() {
    if (opening) return;
    opening = true;
    failed = false;
    try {
      await onopen();
    } catch {
      failed = true;
    } finally {
      opening = false;
    }
  }
</script>

<button
  type="button"
  data-smart-inbox
  aria-busy={opening}
  class={navRow()}
  onclick={() => void open()}
  ><Icon
    icon="stars-01"
    size={16}
    class="shrink-0 text-muted-foreground"
  /><span class="min-w-0 flex-1 truncate">{homeText(lang, "smartInbox")}</span
  ></button
>
{#if failed}<p role="alert" class="m-0 px-2 pb-1 text-xs text-destructive">
    {homeText(lang, "smartInboxFailed")}
  </p>{/if}
