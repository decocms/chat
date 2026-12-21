// Agents posted deploy banners as a ```card fence in a message's text, often with the JSON on the fence line. The chat
// never draws a card from text (raw JSON, or an empty box when the JSON is on the fence line), so post, edit_message
// and brief_reply refuse such a fence, and update_doc refuses a fence that a document would not draw.
//   bun test scripts/card-fence.test.ts
import { describe, expect, test } from "bun:test";
import { cardOf } from "../shared/card";
import {
  CARD_POST_EXAMPLE,
  cardFences,
  docCardFenceError,
  documentCardSpec,
  messageCardFenceError,
} from "../shared/cardFence";

// The example with its placeholders filled in, as an agent sends it.
const banner = JSON.parse(
  CARD_POST_EXAMPLE.replace("<thread id>", "e21aabee").replace(
    "<owner>/<repo>/commit/<sha>",
    "acme/app/commit/abc1234",
  ),
) as { text: string; card: unknown };
const spec = JSON.stringify(banner.card);

describe("cardFences", () => {
  test("finds a fence with the JSON on the next lines", () => {
    expect(cardFences(`hi\n\`\`\`card\n${spec}\n\`\`\`\n`)).toEqual([
      { rest: "", body: spec },
    ]);
  });
  test("finds a fence with the JSON on the fence line", () => {
    const [f] = cardFences(`\`\`\`card ${spec}\n\`\`\``);
    expect(f?.rest).toBe(spec);
    expect(f?.body).toBe("");
    expect(cardFences('```card{"root":"c"}\n```')).toHaveLength(1);
  });
  test("skips other languages, inline code and a fence inside another fence", () => {
    expect(cardFences("```json\n{}\n```\n```cards\n```")).toEqual([]);
    expect(cardFences("use a ```card fence in a doc")).toEqual([]);
    expect(cardFences("````markdown\n```card\n{}\n```\n````")).toEqual([]);
    expect(cardFences("~~~card\n{}\n~~~")).toHaveLength(1);
  });
});

describe("messageCardFenceError", () => {
  test("refuses any ```card fence in a message, valid or not", () => {
    for (const text of [
      `\`\`\`card ${spec}\n\`\`\``,
      `Deploy:\n\`\`\`card\n${spec}\n\`\`\``,
      "```card\n{}\n```",
    ]) {
      const error = messageCardFenceError(text, "post");
      expect(error).toContain("`card` field of post");
      expect(error).toContain('"url":"#e<thread id>"');
    }
    expect(messageCardFenceError("```card\n{}\n```", "edit_message")).toContain(
      "delete_message",
    );
  });
  test("lets plain text and other fences through", () => {
    expect(messageCardFenceError("🚀 No ar · abc1234", "post")).toBeNull();
    expect(messageCardFenceError("```json\n{}\n```", "post")).toBeNull();
  });
  test("the example is a valid post card with a deploy banner's title", () => {
    const card = cardOf(banner.card, "r1");
    const props = card.elements[card.root]!.props as { title?: string };
    expect(props.title ?? "").toStartWith("🚀");
  });
});

describe("docCardFenceError", () => {
  test("accepts a full card and one component alone", () => {
    expect(
      docCardFenceError(`# A\n\n\`\`\`card\n${spec}\n\`\`\`\n`, "r1"),
    ).toBeNull();
    expect(
      docCardFenceError(
        '```card\n{"type":"Table","title":"Uso","headers":["a"],"rows":[["1"]]}\n```',
        "r1",
      ),
    ).toBeNull();
  });
  test("refuses JSON on the fence line", () => {
    expect(docCardFenceError(`\`\`\`card ${spec}\n\`\`\``, "r1")).toContain(
      "fence line",
    );
  });
  test("refuses a body that is not JSON or not a valid card, with the reason", () => {
    expect(docCardFenceError("```card\n{root: c}\n```", "r1")).toContain(
      "not valid JSON",
    );
    expect(
      docCardFenceError(
        '```card\n{"root":"c","elements":{"c":{"type":"Script"}}}\n```',
        "r1",
      ),
    ).toContain("unknown component");
  });
  test("documentCardSpec wraps one component in a Card, as the document draws it", () => {
    const wrapped = documentCardSpec(
      '{"type":"text","title":"T","content":"x"}',
    );
    expect(cardOf(wrapped, "r1").elements.body!.type).toBe("Text");
    expect(documentCardSpec('{"type":"Nope"}')).toBeNull();
  });
});
