<script lang="ts">
  import { untrack } from "svelte";
  import { paneFocus } from "../room-layout/focus";
  import { OWN_ACTION, quotedText } from "./caret";
  import { answerWriter } from "./preview/answer";
  import AnswerComing from "./preview/AnswerComing.svelte";
  import { createBlocks } from "./preview/blocks.svelte";
  import DocumentBlocks from "./preview/DocumentBlocks.svelte";
  import DocumentEmpty from "./preview/DocumentEmpty.svelte";
  import DocumentNotes from "./preview/DocumentNotes.svelte";
  import DocumentQuote from "./preview/DocumentQuote.svelte";
  import { createEdgeScroll } from "./preview/edgeScroll";
  import { createDocumentScope } from "./preview/scope.svelte";
  import { selectAllIn, selectedIn } from "./preview/selection";
  import type { DocumentSession } from "./session";
  import type { DocumentProps } from "./types";
  /** A doc to read: the live one, or an old version. */
  let {
    text,
    epic,
    props,
    owner,
  }: {
    text: string;
    epic: string | null;
    props: DocumentProps;
    owner: DocumentSession;
  } = $props();
  const uid = $props.id();
  const write = () => owner.mode("edit");
  const scope = untrack(() => createDocumentScope(owner, epic, () => props));
  const blocks = createBlocks(() => ({ text, epic, props }), uid);
  const writer = $derived(answerWriter(props.room, epic, text));
  let root = $state.raw<HTMLElement>(),
    content = $state.raw<HTMLElement>(),
    width = $state.raw(0);
  const empty = () => !text.trim();
  const notes = () => (epic || empty() ? undefined : props.room.docNotes);
  // A click on the text only selects (Gui, deco.chat msg 8757); "Editar" in the doc bar edits. Text selected in the
  // doc: "Citar na resposta" over it puts the passage in the composer as a quote chip (the apps' compose: quotes
  // go before the typed text, then the composer takes the focus).
  let pick = $state.raw<ReturnType<typeof selectedIn>>(null);
  const forget = () => (pick = null);
  const pickSelection = () => {
    pick = props.apps?.compose ? selectedIn(content) : null;
  };
  function quote() {
    const chosen = pick?.text;
    forget();
    if (!chosen || !scope.current()) return;
    const label = chosen.replace(/\s+/g, " ");
    props.apps?.compose?.({
      text: "",
      quotes: [{ label, text: quotedText(chosen) }],
    });
    getSelection()?.removeAllRanges();
  }
  const selectAll = (event: KeyboardEvent) => selectAllIn(content, event);
  const edge = createEdgeScroll(() => root);
  $effect(() => edge.stop);
  function press(event: PointerEvent) {
    forget();
    const { target, button, pointerType } = event;
    if (target instanceof Element && target.closest(OWN_ACTION)) return;
    if (button === 0 && pointerType === "mouse") edge.start(event);
  }
  const plain = () =>
    props.lang === "en"
      ? "Preview shown as plain text. The full document remains available to read, copy and edit."
      : "Prévia em texto simples. O documento completo continua disponível para ler, copiar e editar.";
  const tasksInText = () => blocks.list.some((block) => "tasks" in block);
</script>

<svelte:window
  onpointermove={edge.move}
  onpointerup={edge.stop}
  onpointercancel={edge.stop}
/>

{#snippet writing()}{#if writer}<AnswerComing
      who={writer}
      lang={props.lang}
    />{/if}{/snippet}
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={root}
  bind:clientWidth={width}
  data-document-preview
  tabindex="-1"
  class={[
    "min-h-0 min-w-0 flex-1 overflow-auto p-4 font-sans text-foreground break-words outline-none",
    // In Expand the composer floats over the doc's foot: the end scrolls clear of it.
    paneFocus.current && "pb-32",
  ]}
  onkeydown={selectAll}
  onkeyup={pickSelection}
  onpointerup={pickSelection}
  onpointerdown={press}
>
  {#if notes()?.length}<DocumentNotes
      notes={notes() ?? []}
      lang={props.lang}
    />{/if}
  {#if empty()}<DocumentEmpty
      of={scope.epicId ? "thread" : "room"}
      lang={props.lang}
      member={props.room.members.includes(props.room.me)}
      onedit={write}
      onask={props.taskProps.ask}
    />{:else if blocks.literal}<p
      role="status"
      class="my-2 text-xs text-muted-foreground"
    >
      {plain()}
    </p>{/if}
  <!-- The doc's text: a click selects, as text anywhere else; "Editar" in the doc bar edits. Under 600 px (a phone, a
       narrow pane) a table of 3+ columns reads as cards (Pamela, deco.chat thread f1559c1d). -->
  <div bind:this={content} data-document-text>
    <DocumentBlocks
      {scope}
      {props}
      {blocks}
      source={text}
      tableCards={width > 0 && width < 600}
      beforeTasks={writing}
    />
  </div>
  {#if !tasksInText()}{@render writing()}{/if}
</div>
{#if pick}<DocumentQuote
    place={pick.place}
    lang={props.lang}
    onquote={quote}
    onclose={forget}
  />{/if}
