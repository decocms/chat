import type { CardEl } from "../../../../shared/card";
import type { CardBody } from "./cardBody.svelte";

/** An entry of a List, by the name that its children read it with. */
export type CardItem = [string, unknown];

/** One element of a card. `body` is the card it belongs to. */
export type CardNodeProps<T extends CardEl["type"]> = {
  id: string;
  element: Extract<CardEl, { type: T }>;
  item?: CardItem;
  body: CardBody;
};
