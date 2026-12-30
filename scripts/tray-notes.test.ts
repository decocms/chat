// What is new (thread 1497d9bb): release.json's notes may carry one sentence per line (`pt_desc`, `en_desc`, by
// position). notesOf keeps each sentence with its line, and the "O que há de novo" dialog lists them.
//   bun test scripts/tray-notes.test.ts
import { describe, expect, test } from "bun:test";
import { notesOf } from "../src/trayLatest";
import { itemsAfter } from "../web/features/user-center/releaseNotes";

describe("notesOf", () => {
  test("keeps the notes of a release with no sentences as they were", () => {
    expect(
      notesOf([{ version: "1.11.2", pt: ["Um"], en: ["One"] }], "1.11.2"),
    ).toEqual([{ version: "1.11.2", pt: ["Um"], en: ["One"] }]);
  });
  test("keeps each sentence with its line, also when a line before it is left out", () => {
    const [note] = notesOf(
      [
        {
          version: "1.11.2",
          pt: ["", "Dois", "Três"],
          pt_desc: ["zero", "frase dois", 3],
          en: ["Two"],
        },
      ],
      "1.11.2",
    );
    expect(note).toEqual({
      version: "1.11.2",
      pt: ["Dois", "Três"],
      en: ["Two"],
      pt_desc: ["frase dois", ""],
    });
  });
});

describe("itemsAfter", () => {
  const notes = notesOf(
    [
      { version: "1.11.3", pt: ["C", "B"], en: ["c"], pt_desc: ["sobre C"] },
      {
        version: "1.11.2",
        pt: ["B", "A"],
        en: ["b", "a"],
        en_desc: ["about b", "about a"],
      },
      { version: "1.11.1", pt: ["Z"], en: ["z"] },
    ],
    "1.11.3",
  );
  test("the first time: the newest version only", () => {
    expect(itemsAfter(notes, null, "pt")).toEqual([
      { title: "C", desc: "sobre C" },
      { title: "B", desc: "" },
    ]);
  });
  test("every version above the seen one, a repeated line once, English when asked", () => {
    expect(itemsAfter(notes, "1.11.1", "pt").map((i) => i.title)).toEqual([
      "C",
      "B",
      "A",
    ]);
    expect(itemsAfter(notes, "1.11.1", "en")).toEqual([
      { title: "c", desc: "" },
      { title: "b", desc: "about b" },
      { title: "a", desc: "about a" },
    ]);
  });
});
