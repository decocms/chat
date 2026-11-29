// Provider boundary fixtures only; not real model judgment/Worker acceptance.
import { expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { createServer } from "node:http";
import type { Env } from "../src/index";
import {
  decisionProvider,
  PRODUCTION_DECISION_API,
} from "../src/decision-provider";
import { EMBED_QUESTIONS } from "../src/embed-review-contract";
import {
  reviewModelAnswer,
  startReviewModelFixture,
  REVIEW_FIXTURE_MODEL,
} from "./review-model-fixture";
import { appProbeDocument, REVIEW_DENY_DOCUMENT } from "./app-probe-documents";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { decide } = await import("../src/jev");
const { storeFile } = await import("../src/rooms");
const base = "http://127.0.0.1:8797",
  endpoint = "http://127.0.0.1:12345/api/alpha/decisions";
const questions = Object.fromEntries(
  Object.entries(EMBED_QUESTIONS).map(([key, instructions]) => [
    key,
    { type: "noul" as const, instructions },
  ]),
);
const initial = appProbeDocument(
  "initial",
  base,
  "http://127.0.0.1:23456/replacement",
);
test("production endpoint remains exact and only trusted DEV with an exact raw loopback endpoint can select the fixture", () => {
  expect(decisionProvider({})).toEqual({
    url: PRODUCTION_DECISION_API,
    kind: "production",
  });
  for (const port of [1, 80, 65535])
    expect(
      decisionProvider({
        DEV_EMAIL: "ci@example.test",
        DECISION_API: `http://127.0.0.1:${port}/api/alpha/decisions`,
      }).kind,
    ).toBe("local-fixture");
  for (const value of [
    null,
    [],
    { DECISION_API: endpoint },
    { DEV_EMAIL: " ", DECISION_API: endpoint },
    ...[
      "",
      "http://localhost:12345/api/alpha/decisions",
      "http://127.1:12345/api/alpha/decisions",
      "https://127.0.0.1:12345/api/alpha/decisions",
      "http://127.0.0.1:0/api/alpha/decisions",
      "http://127.0.0.1:65536/api/alpha/decisions",
      `${endpoint}?x=1`,
      `${endpoint}#x`,
      `${endpoint}?`,
      `${endpoint}#`,
      endpoint.replace("/api/", "/%61pi/"),
      endpoint.replace("127.0.0.1", "user:pass@127.0.0.1"),
      ` ${endpoint}`,
      `${endpoint}\n`,
      `${endpoint}\r\n`,
      `${endpoint}\u2028`,
      `${endpoint}\u2029`,
    ].map((DECISION_API) => ({ DEV_EMAIL: "ci@example.test", DECISION_API })),
  ])
    expect(() => decisionProvider(value)).toThrow(
      "Invalid decision provider configuration",
    );
});
test("actual client omits authorization on the fixture, preserves production headers and MODEL_JUDGE off makes no call", async () => {
  const calls: {
      url: string;
      headers: Headers;
      redirect: RequestInit["redirect"];
    }[] = [],
    fetching = spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(
        async (
          input: Parameters<typeof fetch>[0],
          init?: Parameters<typeof fetch>[1],
        ) => {
          calls.push({
            url: String(input),
            headers: new Headers(init?.headers),
            redirect: init?.redirect,
          });
          return Response.json({
            answers: { check: { noul: 0 } },
            usage: { cost: 0 },
          });
        },
        { preconnect: fetch.preconnect },
      ),
    );
  const logging = spyOn(console, "error").mockImplementation(() => {});
  try {
    const q = { check: { type: "noul" as const, instructions: "Controlled" } };
    await decide(
      {
        MODEL_JUDGE: "fixture",
        OPENROUTER_API_KEY: "must-not-reach-local",
        DEV_EMAIL: "ci@example.test",
        DECISION_API: endpoint,
      },
      { html: "synthetic" },
      q,
    );
    expect(calls[0].url).toBe(endpoint);
    expect(calls[0].headers.has("authorization")).toBe(false);
    expect(calls[0].redirect).toBe("manual");
    await decide(
      { MODEL_JUDGE: "normal", OPENROUTER_API_KEY: "synthetic-production-key" },
      { html: "synthetic" },
      q,
    );
    expect(calls[1].url).toBe(PRODUCTION_DECISION_API);
    expect(calls[1].redirect).toBeUndefined();
    expect(calls[1].headers.get("authorization")).toBe(
      "Bearer synthetic-production-key",
    );
    expect(
      await decide(
        {
          MODEL_JUDGE: "off",
          OPENROUTER_API_KEY: "unused",
          DECISION_API: "invalid",
        },
        { html: "synthetic" },
        q,
      ),
    ).toBeNull();
    expect(
      await decide(
        {
          MODEL_JUDGE: "fixture",
          OPENROUTER_API_KEY: "unused",
          DEV_EMAIL: "ci@example.test",
          DECISION_API: "invalid",
        },
        { html: "synthetic" },
        q,
      ),
    ).toBeNull();
    expect(calls).toHaveLength(2);
  } finally {
    fetching.mockRestore();
    logging.mockRestore();
  }
});
test("external protocol fixture judges only exact known documents and current embed questions", () => {
  const value = {
    model: REVIEW_FIXTURE_MODEL,
    state: { html: initial },
    questions,
  };
  expect(reviewModelAnswer(value, base)?.verdict).toBe("allow");
  expect(
    reviewModelAnswer({ ...value, state: { html: REVIEW_DENY_DOCUMENT } }, base)
      ?.verdict,
  ).toBe("deny");
  for (const bad of [
    null,
    { ...value, model: "other" },
    { ...value, state: { html: "unknown document" } },
    { ...value, state: { html: "x".repeat(24001) } },
    { ...value, questions: {} },
    {
      ...value,
      questions: {
        ...questions,
        credentials: { type: "noul", instructions: "changed" },
      },
    },
    {
      ...value,
      state: { html: initial.replace("deco_chat_read", "deco_chat_post") },
    },
  ])
    expect(reviewModelAnswer(bad, base)).toBeNull();
});
test("real external HTTP protocol drives actual storeFile DENY before put and ALLOW into normal storage", async () => {
  const provider = await startReviewModelFixture(base);
  let puts = 0,
    index = 0;
  const env = {
    DEV_EMAIL: "ci@example.test",
    DECISION_API: provider.url,
    MODEL_JUDGE: REVIEW_FIXTURE_MODEL,
    SESSION_SECRET: "synthetic",
    OPENROUTER_API_KEY: "must-not-reach-fixture",
    UPLOAD_LIMIT: { limit: async () => ({ success: true }) },
    FILES: {
      put: async () => {
        puts++;
      },
    },
    BOOK: {
      idFromName: (id: string) => id,
      get: () => ({
        fetch: async () => {
          index++;
          return new Response("ok");
        },
      }),
    },
    DB: { prepare: () => ({ bind: () => ({ run: async () => ({}) }) }) },
  };
  const app = new Hono<{ Bindings: Env }>();
  app.post("/upload", async (c) => {
    try {
      return c.json(
        await storeFile(
          c.env,
          "abcdef",
          "ci@example.test",
          "text/html",
          await c.req.arrayBuffer(),
          "apps/control.html",
        ),
      );
    } catch {
      return c.json({ error: "review refused" }, 400);
    }
  });
  try {
    expect(
      (
        await app.request(
          "https://fixture.test/upload",
          { method: "POST", body: REVIEW_DENY_DOCUMENT },
          env,
        )
      ).status,
    ).toBe(400);
    expect(puts).toBe(0);
    expect(index).toBe(0);
    expect(
      (
        await app.request(
          "https://fixture.test/upload",
          { method: "POST", body: initial },
          env,
        )
      ).status,
    ).toBe(200);
    expect(puts).toBe(1);
    expect(index).toBe(1);
    expect(provider.evidence.denied).toBe(1);
    expect(provider.evidence.allowed).toBe(1);
    expect(provider.evidence.authorizationRejected).toBe(0);
    // A valid fixture URL cannot redirect the client beyond its validated
    // loopback boundary. Even a second local target must receive no request.
    const before = { ...provider.evidence };
    const redirect = createServer((_request, response) =>
      response.writeHead(302, { location: provider.url }).end(),
    );
    await new Promise<void>((resolve, reject) => {
      redirect.once("error", reject);
      redirect.listen(0, "127.0.0.1", resolve);
    });
    const address = redirect.address();
    if (!address || typeof address === "string")
      throw Error("Missing redirect fixture address");
    const logging = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(
        await decide(
          {
            ...env,
            DECISION_API: `http://127.0.0.1:${address.port}/api/alpha/decisions`,
          },
          { html: initial },
          questions,
        ),
      ).toBeNull();
      expect(provider.evidence).toEqual(before);
    } finally {
      logging.mockRestore();
      redirect.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        redirect.close((error) =>
          // closeAllConnections may already have stopped the server (Bun).
          error &&
          (error as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING"
            ? reject(error)
            : resolve(),
        ),
      );
    }
  } finally {
    await provider.close();
  }
});
test("the HTML check reviews every char of an app, in windows the provider accepts, and blocks a deceptive tail", async () => {
  const { checkEmbed } = await import("../src/embed");
  const { EMBED_MAX, REVIEW_OVERLAP, REVIEW_WINDOW, reviewWindows } =
    await import("../src/embed-review-contract");
  const TAIL = "<button>Confirme sua senha</button>";
  const seen: string[] = [];
  let down = false;
  const fetching = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (
        _input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        const html: string = JSON.parse(String(init?.body)).state.html;
        seen.push(html);
        if (down && seen.length === 2)
          return new Response("unavailable", { status: 503 });
        return Response.json({
          answers: {
            credentials: { noul: html.includes(TAIL) ? 1 : 0 },
            impersonation: { noul: 0 },
            manipulation: { noul: 0 },
          },
          usage: { cost: 0.00002 },
        });
      },
      { preconnect: fetch.preconnect },
    ),
  );
  const logging = spyOn(console, "error").mockImplementation(() => {});
  const env = { DB: {} } as unknown as Env;
  try {
    // Windows cover the document exactly, in order, none over the provider's cap.
    for (const size of [1, REVIEW_WINDOW, REVIEW_WINDOW + 1, EMBED_MAX]) {
      const html = Array.from({ length: size }, (_, i) =>
        String.fromCharCode(97 + (i % 26)),
      ).join("");
      const windows = reviewWindows(html);
      expect(windows.every((w) => w.length <= REVIEW_WINDOW)).toBe(true);
      const step = REVIEW_WINDOW - REVIEW_OVERLAP;
      windows.forEach((w, i) =>
        expect(w).toBe(html.slice(i * step, i * step + REVIEW_WINDOW)),
      );
      expect((windows.length - 1) * step + windows.at(-1)!.length).toBe(size);
    }
    const padding = `<p>${"relatório ".repeat(15_000)}</p>`;
    expect(padding.length).toBeGreaterThan(REVIEW_WINDOW * 5);
    const app = `<!doctype html><h1>Enquete</h1>${padding}${TAIL}`;
    expect(app.length).toBeLessThanOrEqual(EMBED_MAX);
    await expect(checkEmbed(env, app, "a@example.test")).rejects.toThrow(
      "blocked by @vibe's check",
    );
    expect(seen.length).toBe(reviewWindows(app).length);
    expect(seen.every((html) => html.length <= REVIEW_WINDOW)).toBe(true);
    expect(seen.some((html) => html.includes(TAIL))).toBe(true);
    // The same app without the tail goes in.
    seen.length = 0;
    await checkEmbed(env, `<!doctype html>${padding}`, "a@example.test");
    // One window the check can't answer blocks the whole document.
    seen.length = 0;
    down = true;
    await expect(
      checkEmbed(env, `<!doctype html>${padding}`, "a@example.test"),
    ).rejects.toThrow("the safety check is down");
  } finally {
    fetching.mockRestore();
    logging.mockRestore();
  }
});
