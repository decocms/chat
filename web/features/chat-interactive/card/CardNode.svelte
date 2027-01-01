<script lang="ts" module>
  import type { Component } from "svelte";
  import type { CardEl } from "../../../../shared/card";
  import CardActions from "./CardActions.svelte";
  import CardButton from "./CardButton.svelte";
  import CardField from "./CardField.svelte";
  import CardFields from "./CardFields.svelte";
  import CardLink from "./CardLink.svelte";
  import CardList from "./CardList.svelte";
  import CardPaper from "./CardPaper.svelte";
  import CardSection from "./CardSection.svelte";
  import CardSelect from "./CardSelect.svelte";
  import CardSeriesNode from "./CardSeriesNode.svelte";
  import CardSurface from "./CardSurface.svelte";
  import CardText from "./CardText.svelte";
  import CardTextInput from "./CardTextInput.svelte";
  import CardToggle from "./CardToggle.svelte";
  import type { CardNodeProps } from "./types";

  /** The component of each element. The ones with one tag, or with a component that knows nothing of cards, are in the
   *  markup below. */
  const PARTS = {
    Card: CardPaper,
    Section: CardSection,
    Text: CardText,
    Fields: CardFields,
    Field: CardField,
    Table: CardSurface,
    Chart: CardSurface,
    LineChart: CardSeriesNode,
    AreaChart: CardSeriesNode,
    BarChart: CardSeriesNode,
    Actions: CardActions,
    Button: CardButton,
    LinkButton: CardLink,
    Select: CardSelect,
    TextInput: CardTextInput,
    Toggle: CardToggle,
    List: CardList,
  } satisfies { [T in CardEl["type"]]?: Component<CardNodeProps<T>> };
  const partOf = (element: CardEl) =>
    (
      PARTS as Partial<Record<string, Component<CardNodeProps<CardEl["type"]>>>>
    )[element.type];
</script>

<script lang="ts">
  import CardSparkline from "../CardSparkline.svelte";
  import CardStat from "../CardStat.svelte";
  import type { CardBody } from "./cardBody.svelte";
  import type { CardItem } from "./types";

  /** One element of a card, by its id. An element with children draws them with this component. */
  let { id, item, body }: { id: string; item?: CardItem; body: CardBody } =
    $props();
  const element = $derived(body.element(id, item));
  const Part = $derived(element && partOf(element));
</script>

{#if !element}{:else if Part}<Part
    {id}
    {element}
    {item}
    {body}
  />{:else if element.type === "Stat"}<CardStat
    stat={element.props}
  />{:else if element.type === "Sparkline"}<CardSparkline
    values={element.props.values}
    height={element.props.height}
  />{:else if element.type === "Divider"}<hr
    class="my-3 border-border"
  />{:else if element.type === "Image"}<img
    src={element.props.url}
    alt={element.props.alt || ""}
    loading="lazy"
    class="block max-w-full rounded-control object-contain"
  />{/if}
