<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { roomAgentText } from "../roomCopy";
  import type { startAgent } from "./start";
  /** "Começando": what is done in a new room, and what comes next. */
  let {
    others,
    agent,
    lang,
    onturnon,
    onclose,
  }: {
    /** The names of the other members. */
    others: readonly string[];
    agent: ReturnType<typeof startAgent>;
    lang: "pt" | "en";
    onturnon: () => void;
    onclose: () => void;
  } = $props();
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
</script>

<div
  class="mx-4 flex items-start gap-3 rounded-surface border border-border p-3"
>
  <span aria-hidden="true">✻</span>
  <div class="min-w-0 flex-1">
    <strong>{text("starting")}</strong>
    <ul class="m-0 list-none space-y-1 p-0">
      <li>✓ {text("roomCreated")}</li>
      <li>
        {others.length
          ? `✓ ${text("members")}: ${others.join(", ")}`
          : `○ ${text("alone")}`}
      </li>
      <li>
        {agent.mark}
        {text(agent.text)}{#if agent.off}<Button
            variant="link"
            size="sm"
            onclick={onturnon}>{text("turnOn")}</Button
          >{/if}
      </li>
      <li>{agent.around ? "✻" : "○"} {text("docNext")}</li>
    </ul>
  </div>
  <Button variant="ghost" size="sm" aria-label={text("close")} onclick={onclose}
    >×</Button
  >
</div>
