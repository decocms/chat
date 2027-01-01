<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import EmbedQuestion from "./EmbedQuestion.svelte";
  import type { OpenQuestion } from "./questions";
  /** What the apps of a message ask, under the message's fold: always in full, also when the message is folded. */
  let {
    questions,
    named,
    vb,
  }: {
    questions: readonly OpenQuestion[];
    /** The message has more than one app: each question says whose it is. */
    named: boolean;
    vb: ChatBridge;
  } = $props();
  /** Only for the person who is in the app that asks: the question can be under the screen's end. Nobody else's page
   *  scrolls. */
  function reveal(node: HTMLElement, open: OpenQuestion) {
    if (open.here()) node.scrollIntoView({ block: "nearest" });
  }
</script>

<div data-app-questions class="space-y-2 pt-1">
  {#each questions as open (open.question)}<div
      data-app-question={open.fileId}
      use:reveal={open}
      class="space-y-1"
    >
      {#if named}<p
          class="m-0 truncate text-xs font-medium text-muted-foreground"
        >
          {open.name}
        </p>{/if}
      <EmbedQuestion question={open.question} choose={open.choose} {vb} />
    </div>{/each}
</div>
