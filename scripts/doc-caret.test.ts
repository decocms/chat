// Click the doc's text to edit it (web/features/documents/caret.ts): where in the Markdown a click in the drawn
// text puts the caret.
import { describe, expect, test } from "bun:test";
import { OWN_ACTION, sourceOffset } from "../web/features/documents/caret";

const doc = [
  "# Lançamento 1.11",
  "",
  "**Agora:** a beta está com 12 pessoas. Veja a [nota da versão](https://x.test/n).",
  "",
  "- Clicar no texto abre a edição",
  "- Clicar no texto abre a edição",
  "",
  "Tom &amp; Jerry, fim.",
].join("\n");

describe("sourceOffset", () => {
  test("a heading's text maps past its # marks", () => {
    expect(sourceOffset(doc, "Lançamento 1.11", 3, 0)).toBe(
      doc.indexOf("Lançamento") + 3,
    );
  });
  test("text after bold maps past the ** marks", () => {
    const piece = " a beta está com 12 pessoas. Veja a ";
    expect(sourceOffset(doc, piece, 7, 20)).toBe(doc.indexOf(piece) + 7);
  });
  test("a link's text maps inside its brackets", () => {
    expect(sourceOffset(doc, "nota da versão", 4, 60)).toBe(
      doc.indexOf("nota da versão") + 4,
    );
  });
  test("a repeated line: the one nearest the click wins", () => {
    const piece = "Clicar no texto abre a edição",
      first = doc.indexOf(piece),
      second = doc.indexOf(piece, first + 1);
    expect(sourceOffset(doc, piece, 2, first)).toBe(first + 2);
    expect(sourceOffset(doc, piece, 2, second + 5)).toBe(second + 2);
  });
  test("text drawn unlike its source: the characters before the caret", () => {
    // Drawn "Tom & Jerry, fim." from "Tom &amp; Jerry, fim."
    const drawn = "Tom & Jerry, fim.",
      at = drawn.indexOf("fim");
    expect(sourceOffset(doc, drawn, at, doc.length - 5)).toBe(
      doc.indexOf("fim"),
    );
  });
  test("a caret at the start of unlike text: the characters after it", () => {
    expect(sourceOffset("a &lt; b", "a < b", 0, 0)).toBe(0);
  });
  test("text not in the source: near, inside the source", () => {
    expect(sourceOffset(doc, "§§§", 1, 9999)).toBe(doc.length);
    expect(sourceOffset(doc, "§§§", 1, -4)).toBe(0);
  });
});

describe("OWN_ACTION", () => {
  test("links, task boxes, cards and apps keep their own click", () => {
    for (const part of [
      "a",
      "input",
      "button",
      "[data-document-app]",
      "[data-document-card]",
      "[data-document-tasks]",
    ])
      expect(OWN_ACTION.split(", ")).toContain(part);
  });
});
