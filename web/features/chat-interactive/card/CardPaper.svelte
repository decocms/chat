<script lang="ts">
  import CardBox from "../../../lib/studio/Card.svelte";
  import CardNode from "./CardNode.svelte";
  import { cardParts } from "../model";
  import type { CardNodeProps } from "./types";

  /** The card itself: title, the content, then the actions as real buttons in a footer of their own. */
  let { element, item, body }: CardNodeProps<"Card"> = $props();
  const parts = $derived(cardParts(body.card, element.children));
  const titled = $derived(!!element.props.title || !!element.props.subtitle);
</script>

<CardBox
  size="flush"
  class="max-w-[36rem] gap-0 overflow-hidden font-sans text-sm break-words [&_h2]:whitespace-pre-wrap [&_p]:whitespace-pre-wrap"
>
  {#snippet child({ props })}<section {...props}>
      {#if titled}<header class="flex flex-col gap-0.5 px-4 pt-3.5 pb-1">
          {#if element.props.title}<h2
              class="m-0 font-sans text-[0.9375rem] leading-6 font-semibold tracking-normal"
            >
              {element.props.title}
            </h2>{/if}
          {#if element.props.subtitle}<p
              class="m-0 text-xs leading-4 text-muted-foreground"
            >
              {element.props.subtitle}
            </p>{/if}
        </header>{/if}
      {#if parts.content.length}<div
          class={["flex flex-col gap-3 px-4 pb-4", titled ? "pt-2" : "pt-4"]}
        >
          {#each parts.content as id (id)}<CardNode {id} {item} {body} />{/each}
        </div>{/if}
      {#each parts.actions as id (id)}<div
          data-card-actions
          class="border-t border-border bg-muted/40 px-4 py-2.5"
        >
          <CardNode {id} {item} {body} />
        </div>{/each}
    </section>{/snippet}
</CardBox>
