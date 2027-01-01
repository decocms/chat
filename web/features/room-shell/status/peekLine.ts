import type { ChatBridge, ChatProps } from "../../../app/chatTypes";
import {
  agentOfPerson,
  isBotOwner,
  messageAuthor,
  prettyModel,
  type threadWorkers,
} from "../../chat/model";

type Message = ChatProps["list"][number];
/** One quiet line: who, and what they said or do. */
export type PeekLine = {
  state: "failed" | "working" | "sent" | "said";
  who: string;
  text: string;
};
type Names = Pick<ChatBridge, "t" | "name">;
/** What came back since the pane opened: the last message with text or a file. */
export const lastSince = (list: readonly Message[], since: number) =>
  list.filter((m) => m.ts > since && (m.text.trim() || m.files?.length)).at(-1);
const snippet = (m: { text: string; files?: readonly { name: string }[] }) =>
  m.text.replace(/\s+/g, " ").trim() || (m.files?.[0]?.name ?? "");

export const failedLine = (
  item: Parameters<typeof snippet>[0],
  vb: Names,
): PeekLine => ({
  state: "failed",
  who: vb.t("Não enviada"),
  text: snippet(item),
});
export const sentLine = (reply: Message, vb: Names): PeekLine => ({
  state: "sent",
  who: vb.t("Você"),
  text: snippet(reply),
});
/** An agent that still works spins beside what it said last. */
export const replyLine = (
  reply: Message,
  working: boolean,
  vb: Names,
): PeekLine => ({
  state: working ? "working" : "said",
  who: messageAuthor(reply, vb),
  text: snippet(reply),
});
export const workingLine = (
  workers: ReturnType<typeof threadWorkers>,
  vb: Names,
): PeekLine => ({
  state: "working",
  who: workers
    .map((w) =>
      agentOfPerson(
        vb,
        // A bot by its own name; an agent by its model, as before.
        (isBotOwner(w.email) && w.name) || prettyModel(w.who),
        w.email,
      ),
    )
    .join(", "),
  text: vb.t(
    workers.length === 1 ? "está trabalhando nisso" : "estão trabalhando nisso",
  ),
});
