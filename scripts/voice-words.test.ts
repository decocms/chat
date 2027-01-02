/** When each word of a voice message is said: from the model's answer to the message, through an edit, to the captions.
 *  The two answers are real ones, from a synthetic voice. */
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { RoomCommandSchema } from "../shared/commands";
import type { Message, Room, RoomEvent } from "../shared/room";
import { reduceRoom } from "../shared/replica/reduce";
import { messageEvents } from "../shared/replica/sync";
import { AttachmentSchema, MessageSchema } from "../shared/room";
import {
  moveWords,
  packStarts,
  readStarts,
  voiceWords,
  VOICE_WORDS_MAX,
} from "../shared/voiceWords";
import { transcribeSpeech } from "../src/speechToText";
import {
  phraseAt,
  spokenVoiceWords,
  voiceCaptions,
  voicePhrases,
} from "../web/features/voice/captions";
import { lines, wordsAt } from "../web/features/voice/wordPlaces";

type Piece = [word: string, start: number, end: number];
const PT: Piece[] = [
  [" Oi,", 0, 0.5],
  [" Ana.", 0.66, 0.88],
  [" Testei", 1.16, 1.68],
  [" a", 1.68, 1.8],
  [" gravação", 1.8, 2.38],
  [" no", 2.38, 2.52],
  [" celular.", 2.52, 3.02],
  [" A", 3.38, 3.58],
  [" onda", 3.58, 3.8],
  [" responde", 3.8, 4.48],
  [" logo", 4.48, 4.6],
  [" quando", 4.6, 5.02],
  [" eu", 5.02, 5.26],
  [" falo.", 5.26, 5.68],
  [" Depois", 5.94, 6.3],
  [" a", 6.3, 6.54],
  [" gente", 6.54, 6.78],
  [" pode", 6.78, 7.14],
  [" ouvir", 7.14, 7.6],
  [" antes", 7.6, 7.82],
  [" de", 7.82, 8.08],
  [" enviar.", 8.08, 8.58],
];
const PT_TEXT =
  "Oi, Ana. Testei a gravação no celular. A onda responde logo quando eu falo. Depois a gente pode ouvir antes de enviar.";
const EN: Piece[] = [
  [" Hi", 0, 0.52],
  [" Ana.", 0.52, 0.76],
  [" I", 3.89, 4.43],
  [" tested", 4.43, 4.81],
  [" the", 4.81, 5.07],
  [" recording", 5.07, 5.51],
  [" on", 5.51, 5.71],
  [" the", 5.71, 5.83],
  [" phone.", 5.83, 6.17],
  [" You", 9.84, 10.4],
  [" can", 10.4, 10.6],
  [" read", 10.6, 10.78],
  [" it", 10.78, 10.96],
  [" and", 10.96, 11.26],
  [" listen", 11.26, 11.58],
  [" at", 11.58, 11.74],
  [" the", 11.74, 11.9],
  [" same", 11.9, 12.12],
  [" time.", 12.12, 12.52],
];
const EN_TEXT =
  "Hi Ana. I tested the recording on the phone. You can read it and listen at the same time.";
const answer = (text: string, pieces: readonly Piece[]) => ({
  text,
  segments: [
    { words: pieces.map(([word, start, end]) => ({ word, start, end })) },
  ],
});
const hear = (output: unknown, lang = "pt") =>
  transcribeSpeech(new Uint8Array([1]), { lang }, async () => output);

test.each([
  ["pt", PT_TEXT, PT],
  ["en", EN_TEXT, EN],
] as const)(
  "the model's times, one for each word (%s)",
  async (lang, text, pieces) => {
    const said = await hear(answer(text, pieces), lang);
    expect(said.text).toBe(text);
    expect(readStarts(said.words, voiceWords(text).length)).toEqual(
      pieces.map(([, start]) => Math.round(start * 100) * 10),
    );
  },
);

test("a word that the model cut in pieces has the time of its first one", async () => {
  const said = await hear(
    answer("Mande o e-mail às 15h30.", [
      [" Mande", 0, 0.4],
      [" o", 0.4, 0.5],
      [" e", 0.5, 0.6],
      ["-mail", 0.6, 0.9],
      [" às", 1, 1.1],
      [" 15h", 1.1, 1.6],
      ["30.", 1.6, 2],
    ]),
  );
  expect(readStarts(said.words, 5)).toEqual([0, 400, 500, 1000, 1100]);
});

const segment = (
  text: string,
  start: number,
  words?: unknown,
): Record<string, unknown> => ({ text, start, end: start + 3, words });
const PHRASES = [" Testei a gravação no celular.", " Depois a gente fala."];
test.each([
  ["no words", undefined],
  ["an empty list", []],
  ["strange words", "strange"],
  ["words with no time", [{ word: " Testei" }]],
  ["a time before the sound", [{ word: PHRASES[0], start: -1 }]],
  ["other words", [{ word: " Olá", start: 0.4 }]],
])("with phrase times only, the phrases are marked: %s", async (_, words) => {
  const said = await hear({
    text: PHRASES.join("").trim(),
    segments: [segment(PHRASES[0]!, 0.4, words), segment(PHRASES[1]!, 3)],
  });
  const count = voiceWords(said.text).length,
    starts = readStarts(said.words, count)!;
  expect(starts).toEqual([...Array(5).fill(400), ...Array(4).fill(3000)]);
  const at = starts.map((start) => ({ start }));
  expect([0, 400, 2999, 3000].map((pos) => wordsAt(at, pos))).toEqual([
    [0, 0],
    [0, 5],
    [0, 5],
    [5, 9],
  ]);
  const phrases = voicePhrases(said.text, said.words, 5000);
  expect(phraseAt(phrases, 2000)).toBe(PHRASES[0]!.trim());
  expect(decodeURIComponent(voiceCaptions(said.text, phrases, 5000))).toEndWith(
    `00:00:00.400 --> 00:00:03.000
Testei a gravação no celular.

00:00:03.000 --> 00:00:05.000
Depois a gente fala.
`,
  );
  // An edit keeps the phrase of each word.
  const edited = "Testei o áudio no celular. Depois a gente fala.";
  expect(readStarts(moveWords(said.words, said.text, edited), count)).toEqual(
    starts,
  );
});
test("one phrase with no word times does not take the times of the others", async () => {
  const said = await hear({
    text: PHRASES.join("").trim(),
    segments: [
      segment(PHRASES[0]!, 0),
      segment(PHRASES[1]!, 3, [
        { word: " Depois", start: 3 },
        { word: " a", start: 3.3 },
        { word: " gente", start: 3.4 },
        { word: " fala.", start: 3.7 },
      ]),
    ],
  });
  expect(readStarts(said.words, 9)).toEqual([
    0, 0, 0, 0, 0, 3000, 3300, 3400, 3700,
  ]);
});

test("a phrase has one mark on each line", () => {
  const box = (
    left: number,
    right: number,
    top: number,
    bottom = top + 18,
  ) => ({
    left,
    right,
    top,
    bottom,
  });
  expect(
    // The third word is a link that is a little higher; then another line.
    lines([box(50, 80, 0), box(85, 99, 0), box(104, 140, -1), box(0, 30, 20)]),
  ).toEqual([box(50, 140, -1, 18), box(0, 30, 20)]);
  expect(lines([])).toEqual([]);
});

test("a text with no times when the model gives none, or not for all of it", async () => {
  for (const output of [
    { text: "oi, Ana" },
    { text: "oi, Ana", segments: [{ start: 0, end: 1 }] },
    { text: "oi, Ana", segments: "strange" },
    // A phrase of another text, and a phrase with no time.
    { text: "oi, Ana", segments: [segment(" olá, Ana", 0)] },
    { text: "oi, Ana", segments: [{ text: " oi, Ana" }] },
    answer("oi, Ana", [[" oi,", 0, 1]]),
    answer("oi, Ana", [
      [" olá,", 0, 1],
      [" Ana", 1, 2],
    ]),
  ])
    expect(await hear(output)).toEqual({ ok: true, text: "oi, Ana" });
  expect(await hear({ text: "", segments: [] })).toEqual({
    ok: true,
    text: "",
  });
});

const TEXT = "Testei a gravação no celular. Depois a gente fala.";
const WORDS = packStarts([0, 500, 600, 1200, 1400, 3000, 3300, 3400, 3700]);
const starts = (text: string) =>
  readStarts(moveWords(WORDS, TEXT, text), voiceWords(text).length);

test("an edit: the words that stay keep their time, the new ones take the time of what they replace", () => {
  expect(starts(TEXT)).toEqual([
    0, 500, 600, 1200, 1400, 3000, 3300, 3400, 3700,
  ]);
  // A wrong word, a mark and a capital.
  expect(starts("testei a narração no celular. Depois, a gente fala!")).toEqual(
    [0, 500, 600, 1200, 1400, 3000, 3300, 3400, 3700],
  );
  // One word that was two.
  expect(starts("Testei a gravação no celular. Depois agente fala.")).toEqual([
    0, 500, 600, 1200, 1400, 3000, 3300, 3700,
  ]);
  // A word nobody said goes with the next one.
  expect(
    starts("Testei a gravação no meu celular. Depois a gente fala."),
  ).toEqual([0, 500, 600, 1200, 1400, 1400, 3000, 3300, 3400, 3700]);
  expect(starts("Depois a gente fala.")).toEqual([3000, 3300, 3400, 3700]);
  // A mention's link reads as its name.
  const ana = "Testei a gravação no celular. Depois a [@Ana](/u/abc) fala.";
  expect(starts(ana)).toHaveLength(voiceWords(ana).length);
});

test("another text has no times, and neither has a list of another length", () => {
  expect(starts("Era outra coisa, desculpa.")).toBeUndefined();
  expect(moveWords(WORDS.slice(1), TEXT, TEXT)).toBeUndefined();
  expect(moveWords(undefined, TEXT, TEXT)).toBeUndefined();
  expect(readStarts([], 0)).toBeUndefined();
});

test("the longest message: a small list, fast to move, that the command takes", () => {
  const long = Array.from({ length: VOICE_WORDS_MAX }, (_, i) =>
    String.fromCharCode(97 + (i % 26)),
  );
  const words = packStarts(long.map((_, i) => i * 150));
  const edited = [...long.slice(0, 700), "x", ...long.slice(900)].join(" ");
  const began = performance.now();
  const moved = moveWords(words, long.join(" "), edited);
  expect(performance.now() - began).toBeLessThan(1500);
  expect(moved).toHaveLength(voiceWords(edited).length);
  const parsed = RoomCommandSchema.parse({
    t: "msg",
    thread: "main",
    text: long.join(" "),
    files: ["f1"],
    voice: { file: "f1", ms: 300_000, wave: [1], words },
  });
  expect(parsed).toMatchObject({ voice: { words } });
  // A time after the limit of a recording never stops the message.
  expect(packStarts([0, 9e9])).toEqual([0, 30_000]);
});

const voiced = (words?: number[]): Message =>
  ({
    id: 5,
    thread: "main",
    author: "ana@example.test",
    ts: 1,
    text: TEXT,
    files: [
      {
        id: "f1",
        name: "voz.m4a",
        type: "audio/mp4",
        size: 1,
        author: "ana@example.test",
        ts: 1,
        voice: { ms: 5000, wave: [1, 2], ...(words ? { words } : {}) },
      },
    ],
  }) as Message;

test("a client that does not know the times reads the message as before", () => {
  const message = voiced(WORDS);
  expect(MessageSchema.parse(message).files![0]!.voice!.words).toEqual(WORDS);
  const older = AttachmentSchema.parse(voiced().files![0]);
  expect(older.voice).toEqual({ ms: 5000, wave: [1, 2] });
});

test("an edit that arrives changes the times with the text; an empty list takes them away", () => {
  const room = {
    id: "r",
    me: "bia@example.test",
    messages: [voiced(WORDS)],
    epics: [],
  } as unknown as Room;
  const after = (event: RoomEvent) =>
    reduceRoom(room, event, "r")!.messages[0]!.files![0]!.voice;
  expect(
    after({ t: "msgEdit", id: 5, text: "Testei", edited: 2, words: [0] }),
  ).toEqual({ ms: 5000, wave: [1, 2], words: [0] });
  expect(
    after({ t: "msgEdit", id: 5, text: "outra", edited: 2, words: [] })!.words,
  ).toBeUndefined();
  // A message read again over HTTP brings its own.
  const read = messageEvents({ ...voiced([0]), text: "Testei", edited: 2 });
  expect(read[1]).toMatchObject({ t: "msgEdit", words: [0] });
  expect(
    messageEvents({ ...voiced(), files: undefined })[1],
  ).not.toHaveProperty("words");
});

mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { editedVoice } = await import("../src/bookMessages");

test("the room keeps the times with the edited text, and the rest of the files as they were", () => {
  const files = JSON.stringify([
    { id: "other", name: "a.pdf", odd: 1 },
    ...voiced(WORDS).files!,
  ]);
  const same = editedVoice(files, TEXT, "Depois a gente fala.")!;
  expect(readStarts(same.words, 4)).toEqual([3000, 3300, 3400, 3700]);
  const [other, voice] = JSON.parse(same.files);
  expect(other).toEqual({ id: "other", name: "a.pdf", odd: 1 });
  expect(voice).toEqual({
    ...voiced().files![0],
    voice: { ms: 5000, wave: [1, 2], words: same.words },
  });
  const gone = editedVoice(files, TEXT, "Era outra coisa.")!;
  expect(gone.words).toEqual([]);
  expect(JSON.parse(gone.files)[1].voice).toEqual({ ms: 5000, wave: [1, 2] });
  // An old voice message, a message with no files, and broken rows: nothing to change.
  expect(
    editedVoice(JSON.stringify(voiced().files), TEXT, "oi"),
  ).toBeUndefined();
  expect(editedVoice(null, TEXT, "oi")).toBeUndefined();
  expect(editedVoice("{", TEXT, "oi")).toBeUndefined();
});

test("an author's edit stores and sends the times", async () => {
  const { Book } = await import("../src/book");
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...args: (string | number | null)[]) {
      const reads = args.length || /^\s*(SELECT|PRAGMA)/i.test(query);
      const rows = reads ? db.query(query).all(...args) : [];
      if (!reads) db.run(query);
      return { toArray: () => rows, one: () => rows[0] };
    },
  };
  const book = new Book(
    { storage: { sql }, waitUntil: () => {} } as never,
    {} as never,
  );
  const sent: RoomEvent[] = [];
  Object.assign(book, {
    linkText: async (text: string) => text,
    refsOf: async () => ({ people: [], agents: [], unresolved: [] }),
    broadcastAbout: (_: number, event: RoomEvent) => sent.push(event),
    relast: async () => {},
    forYouTouch: () => {},
    editMentions: async () => {},
  });
  db.run(
    `INSERT INTO messages (id, thread, author, text, ts, files) VALUES (5, 'main', 'ana@example.test', ?, 1, ?)`,
    [TEXT, JSON.stringify(voiced(WORDS).files)],
  );
  const edit = (text: string) =>
    book.changeMessage(5, { email: "ana@example.test", agent: false }, text);
  expect(await edit("Depois a gente fala.")).toEqual({ ok: true });
  const stored = () =>
    db.query(`SELECT text, files FROM messages WHERE id = 5`).get() as {
      text: string;
      files: string;
    };
  const now = JSON.parse(stored().files)[0].voice.words;
  expect(readStarts(now, 4)).toEqual([3000, 3300, 3400, 3700]);
  expect(sent[0]).toMatchObject({ t: "msgEdit", words: now });
  // Not one old word is in the row.
  expect(JSON.stringify(stored())).not.toContain("gravação");
});

test("the captions: a phrase each, with the time of each word", () => {
  const phrases = voicePhrases(TEXT, WORDS, 5000);
  const file = decodeURIComponent(
    voiceCaptions(TEXT, phrases, 5000).split(",").slice(1).join(","),
  );
  expect(file).toBe(
    `WEBVTT

00:00:00.000 --> 00:00:03.000
Testei <00:00:00.500>a <00:00:00.600>gravação <00:00:01.200>no <00:00:01.400>celular.

00:00:03.000 --> 00:00:05.000
Depois <00:00:03.300>a <00:00:03.400>gente <00:00:03.700>fala.
`,
  );
  expect(phraseAt(phrases, 3500)).toBe("Depois a gente fala.");
  expect(phraseAt([], 3500)).toBeUndefined();
});
test("half of an emoji does not stop the chat", () => {
  for (const words of [undefined, [0, 10, 10]])
    for (const half of ["\ud83c", "\udf89"]) {
      const text = `oi ${half} tchau`,
        file = voiceCaptions(text, voicePhrases(text, words, 1000), 1000);
      expect(decodeURIComponent(file)).toContain("\ufffd");
      expect(decodeURIComponent(file)).toContain("tchau");
    }
  expect(decodeURIComponent(voiceCaptions("oi 🎉", [], 1000))).toContain(
    "oi 🎉",
  );
});
test("the phrase that a screen reader says has no markdown marks", () => {
  const text =
      "Veja **o preço** em [nossa página](https://example.test/a) `hoje`.",
    words = voiceWords(text).map(() => 10);
  expect(phraseAt(voicePhrases(text, words, 5000), 4000)).toBe(
    "Veja o preço em nossa página hoje.",
  );
});
test("edited quote and code fences are not captions or spoken slider text", () => {
  const text = "Alpha\n> Beta\n```js\nGamma > 0\n```";
  const starts = [0, 1000, 1000, 1500, 2000, 2500, 3000, 3500];
  const phrases = voicePhrases(text, packStarts(starts), 5000);
  expect(phraseAt(phrases, 3500)).toBe("Alpha Beta Gamma > 0");
  const timed = decodeURIComponent(voiceCaptions(text, phrases, 5000));
  expect(timed).toContain(
    "Alpha <00:00:01.000>Beta <00:00:02.000>Gamma <00:00:02.500>&gt; <00:00:03.000>0",
  );
  expect(timed).not.toContain("```");
  const plain = decodeURIComponent(voiceCaptions(text, [], 5000));
  expect(plain).toEndWith("\nAlpha Beta Gamma &gt; 0\n");
});
test("nested emphasis is spoken cleanly and inline code stays literal", () => {
  const text = "Alpha **_Beta_** `_Gamma_`";
  const phrases = voicePhrases(text, packStarts([0, 1000, 2000]), 5000);
  expect(phraseAt(phrases, 3000)).toBe("Alpha Beta _Gamma_");
  expect(decodeURIComponent(voiceCaptions(text, phrases, 5000))).toContain(
    "Alpha <00:00:01.000>Beta <00:00:02.000>_Gamma_",
  );
});
test("a displayed quote symbol keeps its own time", () => {
  const starts = packStarts([0, 1000, 1500]);
  const words = moveWords(starts, "guard > Beta", "> > Beta");
  expect(spokenVoiceWords("> > Beta", words)).toEqual([
    { word: ">", start: 1000 },
    { word: "Beta", start: 1500 },
  ]);
});
test("an edited link can span two cues without exposing its URL", () => {
  const text = "[our page](https://example.test)";
  const phrases = voicePhrases(text, packStarts([0, 2500]), 5000);
  expect(phraseAt(phrases, 0)).toBe("our");
  expect(phraseAt(phrases, 2500)).toBe("page");
  expect(decodeURIComponent(voiceCaptions(text, phrases, 5000))).not.toContain(
    "https://example.test",
  );
  expect(decodeURIComponent(voiceCaptions(text, [], 5000))).toEndWith(
    "\nour page\n",
  );
});
test("with no times the caption is the whole text, for the whole sound", () => {
  const file = decodeURIComponent(
    voiceCaptions("1 < 2 & 3\n\nfim", voicePhrases("", undefined, 1), 65_250),
  );
  expect(file).toEndWith(
    "00:00:00.000 --> 00:01:05.250\n1 &lt; 2 &amp; 3 fim\n",
  );
});
test("a long silence or two lines of text start another caption", () => {
  const words = Array.from({ length: 60 }, () => "palavra");
  const all = voicePhrases(
    words.join(" "),
    packStarts(words.map((_, i) => i * 300 + (i > 2 ? 5000 : 0))),
    30_000,
  );
  expect(all[0]!.words).toHaveLength(3);
  for (const one of all)
    expect(one.words.map((w) => w.word).join(" ").length).toBeLessThan(90);
  for (const [i, one] of all.entries())
    if (all[i + 1]) expect(one.end).toBe(all[i + 1]!.start);
});

test("the words of a moment: none before the first, and all those of the same time", () => {
  const at = [200, 500, 500, 900].map((start) => ({ start }));
  expect(wordsAt(at, 0)).toEqual([0, 0]);
  expect(wordsAt(at, 200)).toEqual([0, 1]);
  expect(wordsAt(at, 700)).toEqual([1, 3]);
  expect(wordsAt(at, 5000)).toEqual([3, 4]);
});
