import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { classifyPrompt, foreignScript, isDocument, plainLine, scriptShares, summaryProblem, SUMMARY_MAX } from "../src/roomSummary";

// Test data only: an invented room in Portuguese.
const room = `# Plano da sala de teste
Vamos lançar a página nova na sexta.
ana: o deploy de ontem passou?
bia: passou, falta revisar o texto da página`;

test("a summary in a script that the room does not use is refused; a quoted word is not", () => {
  expect(summaryProblem("## 标题 测试房间：发布计划 ## 摘要 这份文档记录了新页面的发布进度", room)).toBe("document");
  expect(summaryProblem("这份文档记录了新页面（page）的发布进度和待办事项", room)).toBe("script");
  expect(foreignScript("Это комната про запуск страницы", room)).toBe("cyrillic");
  expect(summaryProblem("Lançamento da página nova na sexta; falta revisar o texto.", room)).toBeNull();
  // A name in another script inside a sentence in the room's script.
  expect(summaryProblem("Lançamento da página nova, com o fornecedor 小米, previsto para sexta.", room)).toBeNull();
});

test("a room that uses the script keeps it: a Chinese room gets a Chinese summary, a mixed room both", () => {
  const chinese = "我们周五发布新页面\n昨天的部署通过了吗？\n通过了，还要检查页面的文字";
  expect(summaryProblem("新页面周五发布，还需检查文字。", chinese)).toBeNull();
  expect(summaryProblem("Lançamento da página nova na sexta.", chinese)).toBe("script");
  expect(summaryProblem("新页面周五发布", `${room}\n${chinese}`)).toBeNull();
  // Nothing to compare with (a room with only a file or an emoji): no script is refused.
  expect(foreignScript("新页面周五发布", "🎉 123")).toBeNull();
  expect(Object.keys(scriptShares(`${room}\n${chinese}`)).sort()).toEqual(["han", "latin"]);
});

test("a document is refused: headings, lists, a code block, several lines; one or two plain lines are not", () => {
  expect(isDocument("## Título\nSala de teste")).toBe(true);
  // The stored form: the lines were joined with spaces.
  expect(isDocument("## Título Sala de teste ## Resumo Lançamento na sexta")).toBe(true);
  expect(isDocument("- lançamento\n- revisão")).toBe(true);
  expect(isDocument("1. lançamento")).toBe(true);
  expect(isDocument("```\ncode\n```")).toBe(true);
  expect(isDocument("um\ndois\ntrês")).toBe(true);
  expect(isDocument("Lançamento da página nova na sexta.")).toBe(false);
  expect(isDocument("Corrige a issue #12 e o bug do C# na sexta.")).toBe(false);
  expect(summaryProblem("  \n ", room)).toBe("empty");
});

test("plainLine: one line, no inline marks, cut at the limit", () => {
  expect(plainLine("**Lançamento** da `página`\n nova: [o plano](https://example.test/p)")).toBe("Lançamento da página nova: o plano");
  expect(plainLine("snake_case e 2 * 3 ficam")).toBe("snake_case e 2 * 3 ficam");
  expect(plainLine("a".repeat(500))).toHaveLength(SUMMARY_MAX);
});

test("the prompt: the room's content is data between tags, the rules come after it, the retry says why", () => {
  const prompt = classifyPrompt({ doc: "DOC", transcript: "CONVERSA", folders: ["Produto"], en: false });
  expect(prompt.indexOf("<documento>\nDOC\n</documento>")).toBeGreaterThan(0);
  expect(prompt.indexOf("Regras da resposta")).toBeGreaterThan(prompt.indexOf("</conversa>"));
  expect(prompt).toContain("mesmo idioma das mensagens da conversa");
  expect(prompt).toContain("Na dúvida, português.");
  expect(prompt).toContain("Sem Markdown");
  expect(prompt).not.toContain("resposta anterior");
  expect(classifyPrompt({ doc: "", transcript: "", folders: [], en: true })).toContain("Na dúvida, inglês.");
  expect(classifyPrompt({ doc: "", transcript: "", folders: [], en: false, again: "script" })).toContain("idioma ou alfabeto diferente");
  expect(classifyPrompt({ doc: "", transcript: "", folders: [], en: false, again: "document" })).toContain("não era uma frase de texto puro");
});

// ---- the classify pass: the real Book over an in-memory SQLite (as scripts/call.test.ts), the model mocked ----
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
  env: {},
}));
// What the model answers, call by call, and the prompts it got.
let answers: { title: string; folder: string; summary: string }[] = [];
const prompts: string[] = [];
mock.module("ai", () => ({
  Output: { object: (options: unknown) => options },
  generateText: async (options: { prompt: string }) => {
    prompts.push(options.prompt);
    const output = answers.shift();
    if (!output) throw Error("no answer left");
    return { output, usage: { raw: { cost: 0.001 } } };
  },
}));
const { Book } = await import("../src/book");

function classifyRoom(stored: { title: string; summary: string | null }) {
  const db = new Database(":memory:");
  const cursor = (rows: Record<string, unknown>[], written: number) => ({ toArray: () => rows, one: () => rows[0], rowsWritten: written, [Symbol.iterator]: () => rows[Symbol.iterator]() });
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length) return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const frames: { t: string; summary?: string; title?: string; folder?: string }[] = [];
  const ws = { readyState: 1, send: (frame: string) => { const { method, params } = JSON.parse(frame) as { method: string; params: object }; frames.push({ t: method, ...params }); } };
  // D1: the room's row (title, summary), and what the Book writes to it (Book.touch: ?2 title, ?3 folder, ?4 summary).
  const writes: { title: unknown; folder: unknown; summary: unknown }[] = [];
  const prepare = (query: string) => {
    const bound = (...values: unknown[]) => ({
      run: async () => {
        if (/UPDATE books SET updated_at/.test(query)) writes.push({ title: values[1], folder: values[2], summary: values[3] });
        return { meta: { changes: 0 } };
      },
      first: async () => (/SELECT title, summary FROM books/.test(query) ? stored : null),
      all: async () => ({ results: /SELECT DISTINCT b.folder/.test(query) ? [{ folder: "Produto" }] : [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [ws],
    getTags: () => ["ana@x.test"],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const PEOPLE = { idFromName: (name: string) => name, get: () => ({ fetch: async () => {} }) };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    { DB: { prepare, batch: async () => [] }, PEOPLE, OPENROUTER_API_KEY: "test", MODEL_CLASSIFY: "test/model", DOC_ROOMS: { idFromName: () => "doc", get: () => ({ setText: async () => {}, kickAll: async () => {} }) } } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "abcdef");
  book.wakeAt = async () => {};
  book.members = async () => ["ana@x.test"];
  book.addMessage("main", "ana@x.test", "o deploy de ontem passou? falta revisar o texto da página nova");
  book.addMessage("main", "bia@x.test", "passou, o lançamento fica para sexta");
  writes.length = 0;
  frames.length = 0;
  prompts.length = 0;
  return { book, writes, frames };
}
const good = { title: "Lançamento da página", folder: "Produto", summary: "Lançamento da **página nova** na sexta;\nfalta revisar o texto." };
const chinese = { title: "测试房间：发布计划", folder: "产品", summary: "## 标题\n测试房间：发布计划\n## 摘要\n这份文档记录了新页面的发布进度" };

test("classify: a good answer is stored as one plain line, with one model call", async () => {
  const r = classifyRoom({ title: "Nova sala", summary: "" });
  answers = [good];
  await r.book.classifyRoom("abcdef");
  expect(prompts).toHaveLength(1);
  expect(r.writes.at(-1)).toEqual({ title: "Lançamento da página", folder: "Produto", summary: "Lançamento da página nova na sexta; falta revisar o texto." });
  expect(r.frames.filter((f) => f.t === "meta").at(-1)?.summary).toBe("Lançamento da página nova na sexta; falta revisar o texto.");
});

test("classify: a document in a script that the room does not use is asked again once, and the second answer is stored", async () => {
  const r = classifyRoom({ title: "Nova sala", summary: "" });
  answers = [chinese, good];
  await r.book.classifyRoom("abcdef");
  expect(prompts).toHaveLength(2);
  expect(prompts[0]).not.toContain("resposta anterior");
  expect(prompts[1]).toContain("A resposta anterior foi recusada");
  expect(r.writes.at(-1)?.summary).toBe("Lançamento da página nova na sexta; falta revisar o texto.");
});

test("classify: two refused answers store nothing; a good stored summary stays, a stored one with the same problem is cleared", async () => {
  const kept = classifyRoom({ title: "Nova sala", summary: "Lançamento da página nova na sexta." });
  answers = [chinese, chinese];
  await kept.book.classifyRoom("abcdef");
  expect(prompts).toHaveLength(2);
  // null: Book.touch keeps the column (COALESCE). Not the title or the folder either: they are in the same script.
  expect(kept.writes.at(-1)).toEqual({ title: null, folder: null, summary: null });
  // The stored form of a bad answer from before the check (its lines joined with spaces).
  const cleared = classifyRoom({ title: "Sala de teste", summary: "## 标题 测试房间：发布计划 ## 摘要 这份文档记录了新页面的发布进度" });
  answers = [chinese, chinese];
  await cleared.book.classifyRoom("abcdef");
  expect(cleared.writes.at(-1)?.summary).toBe("");
  // The pass is not run again for the same messages.
  expect(cleared.book.get("classified_at_id")).not.toBeNull();
});
