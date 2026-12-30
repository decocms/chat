import { expect, test } from "bun:test";
import { sentViaText } from "../shared/sentVia";
import {
  rowKey,
  withOutbox,
  type OutboxItem,
} from "../web/features/composer/outbox";
import type { ChatMessage } from "../web/app/chatTypes";

test.each([
  ["a message", undefined],
  ["a reply", 7],
])("%s from the web shows its source before confirmation", (_, replyId) => {
  const author = "me@example.test";
  const item: OutboxItem = {
    clientId: "local-send",
    thread: "main",
    text: "Hello",
    files: [],
    ts: 1000,
    baseline: 0,
    status: "sending",
    replyId,
  };

  const [pending] = withOutbox([], [item], author);
  expect(pending?.sent_via).toBe("web");
  expect(sentViaText(pending?.sent_via)).toBe("Decochat Web");
  expect(pending?.outgoing?.status).toBe("sending");

  const confirmed: ChatMessage = {
    id: 1,
    author,
    thread: item.thread,
    text: item.text,
    ts: item.ts,
    kind: null,
    client_id: item.clientId,
    reply_to: replyId,
    sent_via: "web",
  };
  expect(withOutbox([confirmed], [item], author)).toEqual([confirmed]);
  expect(rowKey(pending!, author)).toBe(rowKey(confirmed, author));
});
