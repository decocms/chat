// "Mandar feedback" (src/feedback.ts): what the Feedback room's thread and the sender's copy say, and what the body
// accepts (prints and videos named by id, at most FEEDBACK_FILES_MAX).
//   bun test scripts/feedback.test.ts
import { describe, expect, mock, test } from "bun:test";
import {
  FEEDBACK_FILES_MAX,
  FEEDBACK_TEXT_MAX,
  FeedbackBody,
  isFeedbackFileType,
} from "../shared/schemas";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { feedbackMessage, feedbackRoom, feedbackTitle, noticeText } =
  await import("../src/feedback");
const { issueCard } = await import("../src/reportCard");
const { cardText } = await import("../shared/card");
const { feedbackCopy } = await import("../web/features/feedback/copy");

const fileId = (n: number) => n.toString(16).padStart(16, "0");

describe("feedback body", () => {
  test("takes prints and videos by id, up to the limit", () => {
    const files = Array.from({ length: FEEDBACK_FILES_MAX }, (_, i) =>
      fileId(i),
    );
    expect(
      FeedbackBody.safeParse({ kind: "problem", text: "trava", files }).success,
    ).toBe(true);
    expect(
      FeedbackBody.safeParse({
        kind: "problem",
        text: "trava",
        files: [...files, fileId(99)],
      }).success,
    ).toBe(false);
    expect(
      FeedbackBody.safeParse({
        kind: "problem",
        text: "trava",
        files: ["../outra-sala"],
      }).success,
    ).toBe(false);
  });

  test("only images and videos attach", () => {
    expect(isFeedbackFileType("image/png")).toBe(true);
    expect(isFeedbackFileType("video/webm")).toBe(true);
    expect(isFeedbackFileType("text/html")).toBe(false);
    expect(isFeedbackFileType("application/pdf")).toBe(false);
  });
});

describe("feedback thread and copy", () => {
  test("the thread opens with a card: who, the text, the system line instead of the bare via", () => {
    const { text, card } = feedbackMessage(
      "b1",
      {
        kind: "problem",
        text: "O checkout trava",
        via: "web",
        system: "web Chrome · macOS",
        page: "/b/x",
      },
      "a@example.test",
    );
    expect(text).toBe("🐞 Problema");
    expect(card.elements[card.root].props).toMatchObject({
      title: text,
      subtitle: "a@example.test",
    });
    const said = cardText(card).split("\n");
    expect(said).toContain("O checkout trava");
    expect(said).toContain("web Chrome · macOS");
    expect(said).toContain("/b/x");
    expect(said).not.toContain("web");
  });

  test("without the system line, the via stays; the longest text fits whole", () => {
    const long = "💚".repeat(FEEDBACK_TEXT_MAX / 2);
    const { card } = feedbackMessage(
      "b1",
      { kind: "idea", text: long, via: "desktop" },
      "a@example.test",
    );
    expect(cardText(card).split("\n")).toContain("desktop");
    expect(cardText(card).match(/💚/gu)?.length).toBe(FEEDBACK_TEXT_MAX / 2);
  });

  test("an agent's report is a card, and links the message only when it has one", () => {
    const report = {
      kind: "missed_message",
      what: "Pulei o pedido",
      who: "ana",
      model: "Claude Opus 5.6",
      client: "Claude Code",
    };
    const { text, card } = issueCard("b1", report);
    expect(text).toBe("🙈 Mensagem perdida");
    expect(cardText(card)).toContain("Pulei o pedido");
    expect(cardText(card)).not.toContain("#m");
    expect(
      cardText(issueCard("b1", { ...report, messageId: 42 }).card),
    ).toContain("#m42");
  });

  test("the copy in the sender's chat counts the attachments", () => {
    expect(
      noticeText(
        { kind: "problem", text: "trava", files: [fileId(1), fileId(2)] },
        false,
      ),
    ).toContain("📎 2 anexos");
    expect(
      noticeText({ kind: "praise", text: "amei", files: [fileId(1)] }, true),
    ).toContain("📎 1 attachment");
    expect(noticeText({ kind: "idea", text: "x" }, false)).not.toContain("📎");
  });

  test("the thanks promise no answer, in the dialog and in the sender's chat", () => {
    const pt = feedbackCopy("pt");
    const en = feedbackCopy("en");
    const sent = { kind: "problem", text: "trava" } as const;
    const said = [pt, en].flatMap((c) => [c.description, c.received]);
    said.push(noticeText(sent, false), noticeText(sent, true));
    for (const words of said)
      expect(words).not.toMatch(
        /avis|respo|novidade|lê todos|answer|repl|tell you|let you know|news|reads every/i,
      );
    expect(noticeText(sent, false)).toStartWith(
      "Recebemos seu feedback (problema). Valeu!",
    );
    expect(noticeText(sent, true)).toStartWith(
      "We got your feedback (problem). Thank you!",
    );
  });

  test("the title names the kind", () => {
    expect(feedbackTitle({ kind: "idea", text: "Atalho pra sala" })).toContain(
      "Ideia",
    );
  });

  test("the room is FEEDBACK_ROOM, else the issues room", () => {
    expect(feedbackRoom({ FEEDBACK_ROOM: "fb", ISSUES_ROOM: "is" })).toBe("fb");
    expect(feedbackRoom({ ISSUES_ROOM: "is" })).toBe("is");
  });
});
