import type { Card, CardEl } from "../../../shared/card";
import type { Message, Room } from "../../../shared/room";
import type { ChatActions, ChatBridge } from "../../app/chatTypes";
import type { CardBody } from "./cardBody.svelte";
import type { Choices } from "./model";

export type CardViewProps = {
  card: Card;
  room: Room;
  vb: Pick<ChatBridge, "t">;
} & (
  | { readOnly?: false; message: Message; actions: ChatActions }
  | {
      readOnly: true;
      message?: never;
      actions: Pick<ChatActions, "navigate" | "navigateRich" | "openApp">;
    }
);

/** An entry of a List, by the name that its children read it with. */
export type CardItem = [string, unknown];

/** One element of a card. `body` is the card it belongs to. */
export type CardNodeProps<T extends CardEl["type"]> = {
  id: string;
  element: Extract<CardEl, { type: T }>;
  item?: CardItem;
  body: CardBody;
};

/** What every interactive part of a message gets. */
export type InteractiveProps = {
  message: Message;
  room: Room;
  actions: ChatActions;
  vb: ChatBridge;
};

/** An agent's question, as options or as a permission. */
export type ChoicesProps = InteractiveProps & { choices: Choices };
