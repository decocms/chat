// One page has one language: web/main.ts decides it before the app's code loads, and a switch in another tab (the
// cookie) changes only the next page. A page in Portuguese never asks for the English words.
import { afterAll, expect, test } from "bun:test";
import { createBrowserApplicationServices } from "../web/features/application/browser";
import {
  createApplicationCopy,
  setEnglish,
} from "../web/features/application/copy";
import { EN } from "../web/features/application/english";
import {
  loadWords,
  pageLanguage,
  signInLanguage,
} from "../web/features/application/pageLanguage";

// The other files of the run read the app in English (english-words.ts).
afterAll(() => setEnglish(EN));

/** A browser with no storage and no answers. */
function browser(cookie: string) {
  const listens = { addEventListener() {}, removeEventListener() {} };
  const document = {
    ...listens,
    cookie,
    visibilityState: "visible",
    hasFocus: () => true,
  };
  const window = {
    ...listens,
    document,
    navigator: { language: "pt-BR" },
    location: new URL("http://x/"),
    history: { state: null, pushState() {}, replaceState() {} },
    fetch: async () => new Response("{}", { status: 503 }),
    setTimeout,
    queueMicrotask,
    matchMedia: () => ({ ...listens, matches: false }),
  };
  return { document, window } as unknown as {
    document: Document;
    window: Window & typeof globalThis;
  };
}

/** Runs `run` with the globals of a page, which the app's push service reads; then bun has its own again. */
function asPage<T>(window: Window & typeof globalThis, run: () => T): T {
  const names = ["window", "document", "matchMedia"] as const;
  const before = names.map((name) =>
    Object.getOwnPropertyDescriptor(globalThis, name),
  );
  const give = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, { value, configurable: true });
  give("window", window);
  for (const name of names.slice(1)) give(name, window[name]);
  try {
    return run();
  } finally {
    names.forEach((name, index) => {
      const old = before[index];
      if (old) Object.defineProperty(globalThis, name, old);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
}

for (const [first, then, text] of [
  ["en", "pt", "Open"],
  ["pt", "en", "Abrir"],
] as const)
  test(`a page that starts in ${first} stays in it when another tab switches to ${then}`, async () => {
    setEnglish({});
    const { document, window } = browser(`vb_lang=${first}`);
    const language = pageLanguage(document, "pt-BR");
    await loadWords(language);
    // The app's code is still loading.
    document.cookie = `vb_lang=${then}`;
    const seen = asPage(window, () => {
      const services = createBrowserApplicationServices({
        window,
        document,
        language,
        shellVersion: null,
      });
      services.dispose();
      return [services.language, services.locale, services.t("Abrir")];
    });
    expect(seen).toEqual([first, first === "en" ? "en-US" : "pt-BR", text]);
  });

test("a sign-in page has the language of the server's HTML", () => {
  const of = (lang: string) => signInLanguage({ documentElement: { lang } });
  expect([of("en"), of("en-US"), of("pt-BR"), of("")]).toEqual([
    "en",
    "en",
    "pt",
    "pt",
  ]);
});

test("a page in Portuguese does not ask for the English words, and a page in English has them before it draws", async () => {
  setEnglish({});
  let asked = 0;
  const load = async () => (asked++, { EN: { Abrir: "Open" } });
  await loadWords("pt", load);
  expect(asked).toBe(0);
  await loadWords("en", load);
  expect(asked).toBe(1);
  expect(createApplicationCopy("en")("Abrir")).toBe("Open");
});

test("the English file does not load: a page in Portuguese still comes, a page in English does not start", async () => {
  const load = () => Promise.reject(new Error("gone"));
  await loadWords("pt", load);
  await expect(loadWords("en", load)).rejects.toThrow("gone");
});
