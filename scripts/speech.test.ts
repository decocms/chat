// src/speech.ts: the push's `speech` field, the text that Android Auto reads aloud. No Markdown marks, a code block is
// one word, a link is its text, and it is cut at a sentence end within SPEECH_MAX characters.
import { expect, test } from "bun:test";
import {
  agentSpeech,
  cutAtSentence,
  SPEECH_MAX,
  toSpeech,
} from "../src/speech";

test("the Markdown marks go and the words stay", () => {
  expect(
    toSpeech("## Pronto\n\nO **gráfico** está _no_ ~~doc~~ `src/book.ts`."),
  ).toBe("Pronto. O gráfico está no doc src/book.ts.");
  expect(toSpeech("> citado\n\n- um\n- dois\n1. três\n- [x] feito")).toBe(
    "citado. um. dois. três. feito.",
  );
  // A lone _ or * inside a word is not a mark.
  expect(toSpeech("snake_case e 2*3*4 ficam")).toBe(
    "snake_case e 2*3*4 ficam.",
  );
  expect(toSpeech("fala com @dex e <b>ana</b>")).toBe("fala com dex e ana.");
});

test("a code block is one word, in the reader's language", () => {
  expect(
    toSpeech(
      "Rode isto:\n\n```bash\nbun run check\nbun test\n```\n\nE pronto.",
    ),
  ).toBe("Rode isto: (código). E pronto.");
  expect(toSpeech("Run:\n```\nx\n```", true)).toBe("Run: (code).");
  // Two blocks in a row are said once; a block cut off at the end of the message still goes.
  expect(toSpeech("```ts\na\n```\n```js\nb\n```\nfim")).toBe("(código). fim.");
  expect(toSpeech("Veja:\n```\nunclosed")).toBe("Veja: (código).");
});

test("a link keeps only its text; a bare URL is its host", () => {
  expect(
    toSpeech("Abri o [PR #12](https://github.com/decocms/chat/pull/12)."),
  ).toBe("Abri o PR #12.");
  expect(
    toSpeech(
      "![gráfico](https://x.dev/a.png) em https://www.github.com/decocms/chat?x=1",
    ),
  ).toBe("gráfico em github.com.");
  expect(toSpeech("<https://chat.decocms.com/b/abc>")).toBe(
    "chat.decocms.com.",
  );
});

test("a table is read row by row; a pipe outside a table stays", () => {
  expect(toSpeech("rode `a | b` ou a|b")).toBe("rode a | b ou a|b.");
  expect(toSpeech("| a | b |\n|---|:-:|\n| 1 | 2 |\n\n---")).toBe(
    "a, b. 1, 2.",
  );
});

test("a long text is cut at the last sentence end that fits", () => {
  const sentence = "Frase com algumas palavras. ";
  const out = toSpeech(sentence.repeat(30));
  expect(out.length).toBeLessThanOrEqual(SPEECH_MAX);
  expect(out.endsWith("palavras.")).toBe(true);
  expect(out.length).toBeGreaterThan(SPEECH_MAX - sentence.length);
  // Short text is not touched.
  expect(toSpeech("Feito.")).toBe("Feito.");
  expect(toSpeech("")).toBe("");
});

test("a text with no sentence end early enough is cut at a word, with an ellipsis", () => {
  const out = toSpeech(`Curta. ${"palavra ".repeat(80)}`);
  expect(out.length).toBeLessThanOrEqual(SPEECH_MAX);
  expect(out.endsWith("palavra…")).toBe(true);
  expect(cutAtSentence("a".repeat(500), 10)).toBe(`${"a".repeat(9)}…`);
  expect(cutAtSentence("Um dois três quatro cinco", 12)).toBe("Um dois…");
  expect(cutAtSentence("Um. Dois três quatro cinco seis.", 20)).toBe(
    "Um. Dois três…",
  );
});

test("an agent's own speech stays as written when it is plain, and is never refused", () => {
  expect(agentSpeech("Pronto: o PR passou no CI e está em revisão.")).toBe(
    "Pronto: o PR passou no CI e está em revisão.",
  );
  // Anything that slips in goes: marks and the link's URL as in toSpeech, and a code block entirely.
  expect(
    agentSpeech(
      "**Feito.** Veja [o PR](https://github.com/decocms/chat/pull/1).\n```sh\nbun test\n```",
    ),
  ).toBe("Feito. Veja o PR.");
  expect(agentSpeech("Abri em https://chat.decocms.com/b/abc?x=1 agora.")).toBe(
    "Abri em chat.decocms.com agora.",
  );
  // A longer one is cut at a sentence end within SPEECH_MAX.
  const long = agentSpeech("Uma frase curta e clara. ".repeat(40))!;
  expect(long.length).toBeLessThanOrEqual(SPEECH_MAX);
  expect(long.endsWith(".")).toBe(true);
  for (const none of [undefined, null, 3, "", "   ", "```\n```"])
    expect(agentSpeech(none)).toBeUndefined();
});
