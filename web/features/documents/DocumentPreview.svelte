<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { get } from "svelte/store";
  import type { PanelProps } from "../../app/panels";
  import type { DocumentProps } from "./types";
  import RichNodes from "../rich-text/RichNodes.svelte";
  import { createRichSession } from "../rich-text/session";
  import { scopedRichFileIndex } from "../rich-text/fileContext";
  import type { DocumentSession } from "./session";
  import type { RichActions, RichContext } from "../rich-text/types";
  import Tasks from "../tasks/Tasks.svelte";
  import Mermaid from "./Mermaid.svelte";
  import {
    documentBlocks,
    documentAppNodes,
    mermaidSource,
    documentCardSource,
  } from "./preview";
  import DeferredDocumentCard from "./DeferredDocumentCard.svelte";
  import {
    documentAppMarkers,
    resizeDocumentApp,
    documentAppKey,
    createDocumentAppAuthority,
  } from "./appMarkers";
  import DeferredDocumentApp from "./DeferredDocumentApp.svelte";
  import { threadWorkers } from "../chat/model";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { paneIcons } from "./paneIcons";
  import { paneFocus } from "../room-layout/focus";
  import { OWN_ACTION, quotedText } from "./caret";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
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
  const idPrefix = $props.id();
  // A question just became this epic and its Claude is on it, but the doc is still the seed (Gui #2720): show that
  // the answer is coming instead of an empty doc. Seed = epicDocSeed: title and goal only (older docs: with empty
  // Contexto and Decisões).
  const SEED =
    /## Contexto\s*\n\s*-\s*\n[\s\S]*## Decisões\s*\n\s*-\s*(?:\n## Tarefas[\s\S]*)?$|^#\s.*\s+\*\*Objetivo:\*\*.*\s*(?:## Tarefas[\s\S]*)?$/;
  const isAnswer = $derived(
    !!epic && !!props.room.epics.find((e) => e.id === epic)?.answer,
  );
  // An answer epic's doc starts as just its title (+ the task list at the end, Gui #2767).
  const blank = $derived(
    SEED.test(text) ||
      (isAnswer &&
        !text
          .replace(/^#\s.*$/m, "")
          .replace(/##\s*Tarefas[\s\S]*$/, "")
          .trim()),
  );
  // Only an answer epic (a question): a work epic's seed doc is a plan template, not an answer on its way.
  const writer = $derived(
    epic && blank && isAnswer
      ? (threadWorkers(props.room, epic, Date.now())[0] ?? { who: "Claude" })
      : null,
  );
  const fileIndex = scopedRichFileIndex();
  const binding = untrack(() => ({
    account: props.room.me,
    roomId: props.room.id,
    epicId: epic,
  }));
  let active = true;
  onDestroy(() => (active = false));
  const current = () => {
    const target = owner.target();
    return (
      active &&
      owner.authorized() &&
      target?.account === binding.account &&
      target.roomId === binding.roomId &&
      target.epicId === binding.epicId
    );
  };
  const actions: RichActions = {
    navigate: (id, thread) => {
      if (current()) props.actions.navigate(id, thread);
    },
    openFile: (file) => {
      if (current()) props.actions.openFile(file);
    },
    navigateRich: (target) => {
      if (current()) props.actions.navigateRich?.(target);
    },
    openFileReference: (file) => {
      if (current()) props.actions.openFileReference?.(file);
    },
    openAppLink: (link) => {
      if (current()) props.actions.openAppLink?.(link);
    },
    ensureFileIndex: () => {
      if (current()) props.actions.ensureFileIndex?.();
    },
  };
  const taskProps: PanelProps = $derived({
    ...props.taskProps,
    send: (command) => (current() ? props.taskProps.send(command) : false),
    request: (command) =>
      current()
        ? props.taskProps.request(command)
        : Promise.resolve({ ok: false, error: "disconnected" }),
  });
  const context: RichContext = $derived({
    room: props.room,
    pageUrl: location.href,
    idPrefix,
    policy: "document",
    fileLabel: props.taskProps.vb.t("arquivo"),
    fileIndex,
  });
  const session = createRichSession();
  onDestroy(() => session.dispose());
  const nodes = $derived(session.render(text, "markdown", context));
  // An answer epic's doc is only the answer (Gui #2798): no task list in it.
  const hasTasks = $derived(
    (!!epic && !isAnswer) ||
      (props.thread === "main" && !!props.room.roomTasks?.length),
  );
  const literal = $derived(nodes.length === 1 && nodes[0].kind === "text");
  const blocks = $derived(
    documentBlocks(
      props.apps ? documentAppNodes(nodes, text) : nodes,
      hasTasks,
    ),
  );
  const appMarkers = $derived(documentAppMarkers(text));
  function blockKey(
    block: ReturnType<typeof documentBlocks>[number],
    index: number,
  ) {
    const keys: string[] = [];
    function collect(node: import("../rich-text/types").RichNode) {
      if (node.kind === "element" && node.documentAppSlot !== undefined)
        keys.push(documentAppKey(appMarkers[node.documentAppSlot]!));
      else if ("children" in node) node.children.forEach(collect);
    }
    if ("node" in block) collect(block.node);
    return keys.length ? "apps:" + JSON.stringify(keys) : "block:" + index;
  }
  let root = $state<HTMLElement>(),
    content = $state<HTMLElement>(),
    width = $state(0);
  // Under 600 px (a phone, a narrow pane) a table of 3+ columns reads as cards (Pamela, deco.chat thread f1559c1d).
  const tableCards = $derived(width > 0 && width < 600);
  // A click on the text only selects (Gui, deco.chat msg 8757); "Editar" in the doc bar edits. Text selected in the
  // doc: "Citar na resposta" over it puts the passage in the composer as a quote chip (the apps' compose: quotes
  // go before the typed text, then the composer takes the focus).
  let pick = $state<{ text: string; rect: DOMRect } | null>(null);
  const pickAnchor = $derived(
    pick ? { getBoundingClientRect: () => pick!.rect } : null,
  );
  function pickSelection() {
    const selection = getSelection();
    const range =
      selection && !selection.isCollapsed && selection.rangeCount
        ? selection.getRangeAt(0)
        : null;
    const text = range ? selection!.toString().trim() : "";
    pick =
      content &&
      range &&
      text &&
      props.apps?.compose &&
      content.contains(range.commonAncestorContainer)
        ? { text, rect: range.getBoundingClientRect() }
        : null;
  }
  function quote() {
    const text = pick?.text;
    pick = null;
    if (!text || !current()) return;
    props.apps?.compose?.({
      text: "",
      quotes: [{ label: text.replace(/\s+/g, " "), text: quotedText(text) }],
    });
    getSelection()?.removeAllRanges();
  }
  // ⌘A / Ctrl+A with the preview focused selects only the doc, not the page.
  function selectAll(event: KeyboardEvent) {
    if (
      !content ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.key.toLowerCase() !== "a" ||
      (event.target instanceof Element &&
        event.target.closest("input, textarea, select, [contenteditable]"))
    )
      return;
    event.preventDefault();
    const range = document.createRange();
    range.selectNodeContents(content);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  // A drag that selects text near the preview's top or bottom edge scrolls it.
  let dragY: number | null = null,
    frame = 0;
  const EDGE = 40;
  function edgeScroll() {
    frame = 0;
    if (dragY === null || !root) return;
    const box = root.getBoundingClientRect(),
      over =
        dragY < box.top + EDGE
          ? dragY - (box.top + EDGE)
          : dragY > box.bottom - EDGE
            ? dragY - (box.bottom - EDGE)
            : 0;
    if (!over) return;
    root.scrollTop +=
      Math.sign(over) * Math.min(24, Math.ceil(Math.abs(over) / 3));
    frame = requestAnimationFrame(edgeScroll);
  }
  function stopDrag() {
    dragY = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  onDestroy(stopDrag);
  const appCurrent = createDocumentAppAuthority(
    () => get(owner.state).text,
    current,
  );
</script>

<svelte:window
  onpointermove={(event) => {
    if (dragY === null) return;
    if (!(event.buttons & 1)) return stopDrag();
    dragY = event.clientY;
    if (!frame) frame = requestAnimationFrame(edgeScroll);
  }}
  onpointerup={stopDrag}
  onpointercancel={stopDrag}
/>

{#snippet appSlot(index: number)}
  {#if props.apps && appMarkers[index]}
    <DeferredDocumentApp
      props={props.apps}
      marker={appMarkers[index]!}
      source={text}
      current={appCurrent}
      resize={(source, marker, size) => {
        if (!current()) return;
        const target = owner.target();
        if (!target) return;
        const next = resizeDocumentApp(source, marker, size);
        if (next !== null) owner.rewrite(target, source, next);
      }}
      open={() => {
        const marker = appMarkers[index];
        if (current() && marker) props.openApp?.(marker);
      }}
    />
  {/if}
{/snippet}

{#snippet taskSlot()}<section data-document-tasks class="my-3">
    <Tasks {...taskProps} thread={epic ?? "main"} />
  </section>{/snippet}
{#snippet cardSlot(source: string, node: import("../rich-text/types").RichNode)}
  <div data-document-card class="contents">
    <DeferredDocumentCard
      {source}
      room={props.room}
      actions={{
        ...actions,
        openApp: (target) => {
          if (current()) props.openApp?.(target);
        },
      }}
      t={props.taskProps.vb.t}
      {current}
      lang={props.lang}
      >{#snippet fallback()}<RichNodes
          nodes={[node]}
          {actions}
        />{/snippet}</DeferredDocumentCard
    >
  </div>
{/snippet}
{#snippet writing()}{#if writer}<div
      role="status"
      data-doc-writing
      class="my-4 grid gap-2"
    >
      <b class="text-sm font-semibold text-primary"
        >✻ {props.lang === "en"
          ? `${writer.who || "Claude"} is writing the answer…`
          : `${writer.who || "Claude"} está escrevendo a resposta…`}</b
      >
      {#each ["w-full", "w-full", "w-full", "w-1/2"] as width, line (line)}<i
          class="block h-3 animate-pulse rounded-md bg-muted {width}"
        ></i>{/each}
    </div>{/if}{/snippet}
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={root}
  bind:clientWidth={width}
  data-document-preview
  tabindex="-1"
  class={[
    "min-h-0 min-w-0 flex-1 overflow-auto p-4 font-sans text-foreground break-words outline-none",
    // In Expand the composer floats over the doc's foot: the end scrolls clear of it.
    $paneFocus && "pb-32",
  ]}
  onkeydown={selectAll}
  onkeyup={pickSelection}
  onpointerup={pickSelection}
  onpointerdown={(event) => {
    pick = null;
    if (
      event.button === 0 &&
      event.pointerType === "mouse" &&
      !(event.target instanceof Element && event.target.closest(OWN_ACTION))
    )
      dragY = event.clientY;
  }}
>
  {#if !epic && text.trim() && props.room.docNotes?.length}<aside
      aria-label={props.lang === "en"
        ? "Document review"
        : "Revisão do documento"}
      class="mb-3 space-y-1 rounded-control border border-border bg-muted p-3 text-sm text-muted-foreground"
    >
      {#each props.room.docNotes as note, index (index)}<p class="m-0">
          {note}
        </p>{/each}
    </aside>{/if}
  {#if !text.trim()}{@const en =
      props.lang ===
      "en"}{#snippet write()}{#if props.room.members.includes(props.room.me)}<Button
          onclick={() => owner.mode("edit")}
          ><Icon icon="pencil-01" size={16} />{en
            ? "Start writing"
            : "Começar a escrever"}</Button
        >{/if}{/snippet}<PaneEmpty
      icon={paneIcons.doc}
      title={epic
        ? en
          ? "This thread has no doc yet"
          : "Esta thread ainda não tem doc"
        : en
          ? "Write what this room is for"
          : "Escreva pra que serve esta sala"}
      description={epic
        ? en
          ? "The plan, the decisions and what was delivered in this thread."
          : "O plano, as decisões e o que foi entregue nesta thread."
        : en
          ? "The goal, what's in and what's out, and how you'll know it worked. Every Claude in the room reads this first."
          : "O objetivo, o que entra e o que fica de fora, e como saber que deu certo. Todo Claude da sala lê isto primeiro."}
      action={write}
      ask={epic
        ? en
          ? "Write this thread's doc: the plan, what's decided and what's left."
          : "Escreve o doc desta thread: o plano, o que já foi decidido e o que falta."
        : en
          ? "Read the project and write the room doc: goal, scope, success criterion and next steps."
          : "Lê o projeto e escreve o doc da sala: objetivo, escopo, critério de sucesso e próximos passos."}
      askLabel={en ? "Ask your Claude" : "Peça pro seu Claude"}
      onask={props.taskProps.ask}
    />{/if}
  {#if literal && text.trim()}<p
      role="status"
      class="my-2 text-xs text-muted-foreground"
    >
      {props.lang === "en"
        ? "Preview shown as plain text. The full document remains available to read, copy and edit."
        : "Prévia em texto simples. O documento completo continua disponível para ler, copiar e editar."}
    </p>{/if}
  <!-- The doc's text: a click selects, as text anywhere else; "Editar" in the doc bar edits. -->
  <div bind:this={content} data-document-text>
    {#each blocks as block, index (blockKey(block, index))}
      {#if "tasks" in block}{@render writing()}
        <section data-document-tasks class="my-3">
          <Tasks {...taskProps} thread={epic ?? "main"} />
        </section>
      {:else}{@const diagram = mermaidSource(
          block.node,
        )}{#if diagram !== null}<div data-document-diagram>
            <Mermaid source={diagram} {context} {actions} lang={props.lang} />
          </div>{:else}<div
            class={block.node.kind === "text"
              ? "whitespace-pre-wrap break-words"
              : "min-w-0"}
          >
            <RichNodes
              nodes={[block.node]}
              {actions}
              doc={{
                taskSlot,
                appSlot,
                cardSlot,
                tableCards,
                lang: props.lang,
                cardSource: documentCardSource,
                appKey: (index) => documentAppKey(appMarkers[index]!),
              }}
            />
          </div>{/if}{/if}
    {/each}
  </div>
  {#if writer && !blocks.some((block) => "tasks" in block)}{@render writing()}{/if}
</div>
{#if pickAnchor}<Popover
    open
    onOpenChange={(open) => {
      if (!open) pick = null;
    }}
    ><PopoverContent
      customAnchor={pickAnchor}
      side="top"
      sideOffset={6}
      class="w-auto p-1"
      data-doc-quote
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      ><Button
        variant="ghost"
        size="sm"
        onpointerdown={(event: PointerEvent) => event.preventDefault()}
        onclick={quote}
        ><Icon icon="align-left" size={16} />{props.lang === "en"
          ? "Quote in reply"
          : "Citar na resposta"}</Button
      ></PopoverContent
    ></Popover
  >{/if}
