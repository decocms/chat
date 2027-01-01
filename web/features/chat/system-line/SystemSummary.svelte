<script lang="ts">
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import AvatarStack from "../../../lib/components/AvatarStack.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { footerFaces, systemSummary } from "../model";
  import ReaderFace from "../ReaderFace.svelte";
  import { timesText } from "../words";
  import SystemText from "./SystemText.svelte";
  import { hasKind, kindText, peopleText, type AskParts } from "./words";
  /** The run in one line, in the button of its popover: what happened, when, and the faces of the agents it woke. */
  let {
    lines,
    summary,
    asked,
    faces,
    vb,
  }: {
    lines: readonly ChatMessage[];
    summary: ReturnType<typeof systemSummary>;
    /** The first line, when it is an answered question. */
    asked: AskParts | null;
    faces: ReturnType<typeof footerFaces>;
    vb: ChatBridge;
  } = $props();
  const STACK = 3;
  const last = $derived(lines.at(-1)!);
  const span = () => timesText(vb, { from: lines[0]!.ts, to: last.ts });
  const people = $derived(peopleText(vb, summary.people));
  const faceKey = (face: (typeof faces)[number]) => `${face.who}|${face.email}`;
</script>

{#if hasKind(summary, "reminder")}<Icon
    icon="bell-01"
    size={12}
    class="shrink-0"
  />{/if}
{#if hasKind(summary, "deploy")}<Icon
    icon="rocket-01"
    size={12}
    class="shrink-0"
  />{/if}
{#if hasKind(summary, "ask")}<Icon
    icon="help-circle"
    size={12}
    class="shrink-0"
  />{/if}
<span class="min-w-0 md:truncate"
  >{#if summary.same}<SystemText
      line={lines[0]!}
      {asked}
    />{#if lines.length > 1}<span
        data-system-count={lines.length}
        class="ml-1 font-medium tabular-nums">×{lines.length}</span
      >{/if}{:else}{people}{#each summary.kinds as k, i (k.kind)}{i || people
        ? " · "
        : ""}{kindText(vb, k.kind)}<span
        data-system-count={k.n}
        class="ml-1 font-medium tabular-nums">×{k.n}</span
      >{/each}{/if}</span
>
<time class="shrink-0" datetime={new Date(last.ts).toISOString()}>{span()}</time
>
{#if faces.length}<AvatarStack
    size="xs"
    class="shrink-0"
    items={faces.slice(0, STACK)}
    key={faceKey}
    more={Math.max(0, faces.length - STACK)}
    >{#snippet face(face)}<ReaderFace {face} {vb} />{/snippet}</AvatarStack
  >{/if}
