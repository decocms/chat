import { expect, test } from "bun:test";
import { COPY_PROMPT, mailBody, plainCopy, type MailFacts } from "../src/mentionmail";

// A code comment written inside a template literal is text: it reached the mention email as "// raw-text: …".
test("the mention email and its prompt carry no code comment", () => {
  const f: MailFacts = {
    to: "ana@example.com", toName: "Ana", room: { id: "r1", title: "Sala" }, epic: null,
    mentions: [{ from: "Bruno", text: "@Ana revisa o PR?", ts: 1 }], context: "Bruno: oi", people: ["Ana", "Bruno"], myTasks: [], lang: "pt",
  };
  const { html, text } = mailBody(f, plainCopy(f), "https://chat.example.com/b/r1", "https://chat.example.com/mail/off");
  for (const out of [html, text, COPY_PROMPT(f)]) expect(out.replace(/https?:\/\//g, "")).not.toContain("//");
});
