<script lang="ts">
  import AnswerStatus from "./AnswerStatus.svelte";
  import { createCardBody } from "./cardBody.svelte";
  import { cardFileLine } from "./cardFile.svelte";
  import CardNode from "./CardNode.svelte";
  import type { CardViewProps } from "./types";

  /** A card of an agent's message, or of a doc (`readOnly`): its elements, the file it reads and its answer. */
  const props: CardViewProps = $props();
  const body = createCardBody(() => props);
  const fileLine = $derived(
    cardFileLine(body.file.name, body.file.status, body.t),
  );
</script>

<div
  data-card
  data-card-readonly={props.readOnly || undefined}
  class={[
    "space-y-2 font-sans text-sm text-foreground",
    // In the chat a card gets a little room from the line above it (in a doc it sits as it is).
    !props.readOnly && "pt-1.5",
  ]}
>
  <CardNode id={props.card.root} {body} />
  {#if fileLine}<p
      data-card-file={body.file.status?.phase}
      class="m-0 truncate text-[11px] text-muted-foreground"
    >
      {fileLine}
    </p>{/if}
  <AnswerStatus status={body.status} t={props.vb.t} onretry={body.retry} />
</div>
