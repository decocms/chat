// "Mandar feedback" (src/feedback.ts): what the Feedback room's thread and the sender's copy say, and what the body
// accepts (prints and videos named by id, at most FEEDBACK_FILES_MAX).
//   bun test scripts/feedback.test.ts
import { describe, expect, mock, test } from "bun:test";
import {
  FEEDBACK_FILES_MAX,
  FeedbackBody,
  isFeedbackFileType,
} from "../shared/schemas";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { feedbackRoom, feedbackText, feedbackTitle, noticeText } =
  await import("../src/feedback");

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
  test("the thread carries the system line instead of the bare via", () => {
    const text = feedbackText(
      {
        kind: "problem",
        text: "O checkout trava",
        via: "web",
        system: "web Chrome · macOS",
        page: "/b/x",
      },
      "a@example.test",
    );
    expect(text).toContain("🐞 **Problema** · a@example.test");
    expect(text).toContain("web Chrome · macOS · /b/x");
    expect(text).not.toContain("macOS · web");
  });

  test("without the system line, the via stays", () => {
    const text = feedbackText(
      { kind: "idea", text: "Atalho", via: "desktop" },
      "a@example.test",
    );
    expect(text).toContain("desktop");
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
