<script lang="ts">
  // The daily review needs an agent of yours on in the smart Inbox (src/smartInbox.ts reviewDue): with none, one line
  // says so. Hidden until the agents' list answered, so it does not flash. With a runner of yours online
  // (`runnerOnline`), its button opens "Seus agents", which can open an agent there. Without one (the web, no app
  // running), its one action is "Copiar prompt": the person pastes it into their own agent (Gimenes, thread 346655ee).
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { homeText } from "../home/copy";
  import { reviewLinked, runnerOnline, setupPrompt } from "./agents";
  let {
    owner,
    lang = "pt",
    onopen,
  }: {
    owner: RoomAgentSession;
    lang?: "pt" | "en";
    onopen: () => void;
  } = $props();
  const agents = $derived(owner.state);
  const data = $derived($agents.data);
  let copied = $state<"" | "copied" | "failed">("");
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(setupPrompt(location.origin));
      copied = "copied";
    } catch {
      copied = "failed";
    }
  }
</script>

{#if data && !reviewLinked(data)}<div
    data-smart-review-hint
    class="flex flex-col gap-1.5 rounded-surface border border-border bg-card px-3 py-2 text-sm text-foreground"
  >
    <p class="m-0 flex items-center gap-2">
      <Icon
        icon="cpu-chip-01"
        size={16}
        class="shrink-0 text-muted-foreground"
      /><span class="min-w-0 flex-1">{homeText(lang, "smartReviewHint")}</span
      >{#if runnerOnline(data)}<Button
          size="sm"
          data-smart-review-hint-open
          onclick={() => onopen()}
          >{homeText(lang, "smartReviewHintButton")}</Button
        >{:else}<Button size="sm" data-smart-review-hint-copy onclick={copy}
          >{#if copied === "copied"}<Icon icon="check" size={14} />{:else}<Icon
              icon="copy-01"
              size={14}
            />{/if}{homeText(lang, "smartReviewCopy")}</Button
        >{/if}
    </p>
    {#if copied}<p
        role={copied === "failed" ? "alert" : "status"}
        class={[
          "m-0 text-xs",
          copied === "failed" ? "text-destructive" : "text-muted-foreground",
        ]}
      >
        {homeText(
          lang,
          copied === "failed" ? "copyFailed" : "smartReviewCopied",
        )}
      </p>{/if}
  </div>{/if}
