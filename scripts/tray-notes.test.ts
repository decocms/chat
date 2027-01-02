// What is new (thread 1497d9bb): release.json's notes may carry one sentence per line (`pt_desc`, `en_desc`, by
// position). notesOf keeps each sentence with its line, and the "O que há de novo" dialog lists them.
//   bun test scripts/tray-notes.test.ts
import { describe, expect, test } from "bun:test";
import { AppRelease } from "../shared/schemas";
import { notesOf, trayRelease } from "../src/trayLatest";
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
  test("keeps each phone mark with its line, and only true counts", () => {
    const [note] = notesOf(
      [
        {
          version: "1.11.2",
          pt: ["", "Dois", "Três", "Quatro"],
          en: [],
          phone: [true, false, true, "true"],
        },
      ],
      "1.11.2",
    );
    expect(note).toEqual({
      version: "1.11.2",
      pt: ["Dois", "Três", "Quatro"],
      en: [],
      phone: [false, true, false],
    });
  });
  test("no line for phones, or a mark that is not a list: no `phone`", () => {
    for (const phone of [undefined, [false], [], "yes", { 0: true }])
      expect(
        notesOf(
          [{ version: "1.11.2", pt: ["Um"], en: ["One"], phone }],
          "1.11.2",
        ),
      ).toEqual([{ version: "1.11.2", pt: ["Um"], en: ["One"] }]);
  });
  test("the answer's schema keeps the mark (the edge cache reads through it)", () => {
    const notes = notesOf(
      [{ version: "1.11.2", pt: ["Um"], en: ["One"], phone: [true] }],
      "1.11.2",
    );
    const answer = trayRelease("1.11.2", undefined, undefined, notes);
    expect(AppRelease.parse(answer).notes?.[0]?.phone).toEqual([true]);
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
