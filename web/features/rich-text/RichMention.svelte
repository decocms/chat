<script lang="ts">
  import CardPopover from "../profile/CardPopover.svelte";
  import type { RichActions, RichNode } from "./types";

  /** The chip of a person, of the whole room, or of chat itself. */
  let {
    node,
    ondm,
  }: {
    node: Extract<RichNode, { kind: "mention" }>;
    ondm: RichActions["openPerson"];
  } = $props();
  const tone = $derived(
    node.mine
      ? "rounded-sm bg-brand-purple/25 px-1 font-semibold text-brand-purple-text"
      : "rounded-sm bg-brand-purple/12 px-1 font-medium text-brand-purple-text",
  );
</script>

{#if node.who === "room"}<span data-rich-mention="room" class={tone}
    >{node.text}</span
  >{:else if node.who !== "ai"}<!-- A person's mention: a click opens their card (with "Send a message"), as their
    avatar does; the mouse resting on it only underlines it (Gimenes, thread 01699c39). --><CardPopover
    email={node.who}
    {ondm}
    ><span
      data-rich-mention={node.who}
      title={node.who}
      class={[tone, "hover:underline"]}>{node.text}</span
    ></CardPopover
  >{:else}<CardPopover email="ai"
    ><span data-rich-mention={node.who} class={[tone, "hover:underline"]}
      >{node.text}</span
    ></CardPopover
  >{/if}
