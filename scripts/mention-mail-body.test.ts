// The mention email and its model prompt carry no code comment: a `// raw-text: …` once sat inside a template literal
// and went out to recipients as text.
import { expect, test } from "bun:test";
import { COPY_PROMPT, type MailFacts, mailBody, plainCopy } from "../src/mentionmail";

const facts = (lang: "pt" | "en"): MailFacts => ({
  to: "ana@example.test",
  toName: "Ana",
  room: { id: "r1", title: "Sala" },
  epic: { id: "e1", title: "Assunto" },
  mentions: [{ from: "Bruno", text: "olha isto\nlinha dois", ts: 1 }],
  context: "Bruno: olha isto",
  people: ["Ana", "Bruno"],
  myTasks: ["revisar"],
  lang,
});

test("the mention email and its prompt show no code comment", () => {
  for (const lang of ["pt", "en"] as const) {
    const f = facts(lang);
    const { html, text } = mailBody(f, plainCopy(f), "https://chat.example.test/b/r1", "https://chat.example.test/mail/off");
    for (const out of [html, text, COPY_PROMPT(f)]) {
      expect(out).not.toContain("raw-text");
      expect(out).not.toMatch(/(^|\s)\/\/\s|\/\*|\*\//);
    }
  }
});
