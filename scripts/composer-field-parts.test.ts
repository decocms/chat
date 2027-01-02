import { expect, test } from "bun:test";
import {
  fieldParts,
  learnChips,
  NO_CHIPS,
  textRows,
} from "../web/features/composer/field/parts";
import {
  fieldView,
  type FieldLink,
} from "../web/features/composer/fieldTokens";

const url = "https://chat.decocms.com/b/loja",
  other = "https://chat.decocms.com/b/outra";
const room = (text: string, link: string): FieldLink => ({
  start: text.indexOf(link),
  end: text.indexOf(link) + link.length,
  kind: "room",
  label: "Loja",
  mark: { kind: "room", id: "loja", title: "Loja", icon: 0 },
});

test("the mirror draws the whole text, with each mention and each link as its own part", () => {
  const text = `oi @caio em ${url} já`,
    view = fieldView(text, [room(text, url)]),
    parts = fieldParts(view, (handle) => handle === "caio");
  expect(parts.map((part) => part.kind)).toEqual([
    "text",
    "mention",
    "text",
    "chip",
    "text",
  ]);
  // The same letters as the field has: each one sits under the field's own.
  expect(parts.map((part) => part.text).join("")).toBe(view.text);
  expect(fieldParts(fieldView("", []), () => true)).toEqual([]);
});

test("a chip that the field showed keeps its first link, also when two have the same words", () => {
  const text = `${url} ${other}`,
    { tokens } = fieldView(text, [room(text, url), room(text, other)]),
    known = learnChips(NO_CHIPS, tokens);
  expect([...known.values()]).toEqual([url]);
  // Nothing new: the same map.
  expect(learnChips(known, tokens)).toBe(known);
  expect([...learnChips(known, [tokens[1]!]).values()]).toEqual([url]);
});

test("the field has a row for each line, up to 6", () => {
  expect(textRows("")).toBe(1);
  expect(textRows("a\nb")).toBe(2);
  expect(textRows("\n".repeat(50))).toBe(6);
});
