import type { AgentsResult } from "../../../../shared/schemas";
import type { RoomAgentCopyKey } from "../roomCopy";

export type MineAgent = NonNullable<AgentsResult["mine"]>[number];
/** A text of the dialog, in its language now. */
export type DialogText = (
  key: RoomAgentCopyKey,
  vars?: Record<string, string>,
) => string;
/** The words over a field. */
export const FIELD_LABEL = "px-0.5 text-xs font-medium text-muted-foreground";
export const TEXT_LINK =
  "cursor-pointer border-0 bg-transparent p-0 text-left font-sans text-xs text-muted-foreground underline decoration-current/35 underline-offset-4 hover:text-foreground hover:decoration-current";

/** Why the server refused an agent, its name or its picture. */
export const refusalText = (text: DialogText, status: number) =>
  text(
    status === 409
      ? "agentNameTaken"
      : status === 400
        ? "agentNameBad"
        : "agentFailed",
  );
