<script lang="ts">
  import { createRichSession } from "./session";
  import type { RichActions, RichContext, RichMode } from "./types";
  import RichNodes from "./RichNodes.svelte";
  import { scopedRichFileIndex } from "./fileContext";
  import {
    createApplicationCopy,
    resolveApplicationLanguage,
  } from "../application/copy";
  let {
    text,
    mode = "markdown",
    room,
    actions,
    pageUrl,
    t = createApplicationCopy(
      resolveApplicationLanguage(document.cookie, navigator.language),
    ),
    ...context
  }: {
    text: string;
    mode?: RichMode;
    actions: RichActions;
    pageUrl?: string;
    /** The app's copy, for the chips of links to this app and of agents. */
    t?: (text: string, vars?: Record<string, string | number>) => string;
  } & Omit<RichContext, "idPrefix" | "fileIndex" | "pageUrl"> = $props();
  const idPrefix = $props.id();
  const fileIndex = scopedRichFileIndex();
  const session = createRichSession();
  $effect(() => session.dispose);
  const render = () =>
    session.render(text, mode, {
      room,
      policy: context.policy,
      names: context.names,
      pageUrl: pageUrl || location.href,
      idPrefix,
      fileLabel: context.fileLabel,
      fileIndex,
      author: context.author,
    });
  const nodes = $derived(render());
</script>

{#if mode === "inline"}<span
    data-rich-content
    class="min-w-0 break-words font-sans leading-6 text-foreground"
    ><RichNodes {nodes} {actions} {room} {t} /></span
  >
{:else}<div
    data-rich-content
    class={mode === "human" || (nodes.length === 1 && nodes[0].kind === "text")
      ? "min-w-0 max-w-full overflow-x-auto whitespace-pre-wrap break-words font-sans leading-6 text-foreground [&>blockquote:first-child]:mt-1 [&>blockquote:last-child]:mb-0"
      : // The block margins stay between blocks: a lone paragraph sits as close to the name above it as plain text does.
        "min-w-0 max-w-full overflow-x-auto break-words font-sans leading-6 text-foreground [&>:first-child]:mt-0 [&>:last-child]:mb-0"}
  >
    <RichNodes {nodes} {actions} {room} {t} />
  </div>{/if}
