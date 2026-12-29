// An app whose MCP server refuses this person (HTTP 403, JSON-RPC -32003) shows the server's own message, not
// "Não deu para abrir o app.", and has no "Tentar de novo" (Gui, BRIO's "Sem acesso ao MCP do BRIO.").
//   bun test scripts/mcp-app-refused.test.ts
import { expect, mock, test } from "bun:test";

// The same stub as the other room tests (scripts/inbox-brief-open.test.ts): one module for every file of a `bun test` run.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { readMcpAnswer, connFailure } = await import("../src/mcpconn");
const { AppsFailure, createAppsApi, retryable } =
  await import("../web/features/apps/api");
const { failureText } = await import("../web/features/snackbar/model");

const BRIO = "Sem acesso ao MCP do BRIO.";

test("a 403 from the MCP server reaches the app as its message, not the generic failure", async () => {
  const upstream = new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 7,
      error: { code: -32003, message: BRIO, data: { internal: "x" } },
    }),
    { status: 403, headers: { "content-type": "application/json" } },
  );
  const thrown = await readMcpAnswer(upstream, 7).catch((e: unknown) => e);
  const answer = connFailure(thrown);
  expect(answer).toEqual({ error: BRIO, status: 403, code: "mcp_refused" });

  const api = createAppsApi("aaaaaaaaaaaa", async () =>
    Response.json(
      { error: answer.error, code: answer.code },
      { status: answer.status },
    ),
  );
  const failure = await api
    .ui("bbbbbbbbbbbb", "brio", new AbortController().signal)
    .catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(AppsFailure);
  const apps = failure as InstanceType<typeof AppsFailure>;
  expect(apps.refusal).toBe(BRIO);
  expect(apps.accessDenied).toBe(false);
  expect(retryable(apps)).toBe(false);
  expect(failureText(apps, "Não deu para abrir o app.")).not.toBe(
    "Não deu para abrir o app.",
  );
});

test("a JSON-RPC -32003 in a 200 answer is a refusal too; a 403 HTML body never reaches the person", async () => {
  const ok = new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      error: { code: -32003, message: BRIO },
    }),
  );
  expect(
    connFailure(await readMcpAnswer(ok, 1).catch((e: unknown) => e)),
  ).toMatchObject({ status: 403, error: BRIO });
  const html = new Response("<html><script>x()</script></html>", {
    status: 403,
  });
  expect(
    connFailure(await readMcpAnswer(html, 1).catch((e: unknown) => e)),
  ).toEqual({ error: "", status: 403, code: "mcp_refused" });
});

test("only no answer or a 5xx keeps Tentar de novo", () => {
  expect(retryable(new TypeError("Failed to fetch"))).toBe(true);
  expect(retryable(new AppsFailure("x", 502))).toBe(true);
  expect(retryable(new AppsFailure("conexão não encontrada", 404))).toBe(false);
});
