import { afterEach, expect, test } from "bun:test";
import { asError, createLogger } from "../web/lib/logger";
import { failureDetails } from "../web/features/snackbar/errors";

const own = { info: console.info, warn: console.warn, error: console.error };
afterEach(() => void Object.assign(console, own));
/** A logger over a console that only keeps what it got. */
function kept(scope: string) {
  const lines: unknown[][] = [];
  for (const level of ["info", "warn", "error"] as const)
    console[level] = (...args: unknown[]) => void lines.push([level, ...args]);
  return { log: createLogger(scope), lines };
}

test("each line has its level, its scope, the message and the details", () => {
  const { log, lines } = kept("call");
  log.info("a");
  log.warn("b", { code: "forbidden" });
  log.error("c", { status: 500 });
  expect(lines).toEqual([
    ["info", "[call]", "a"],
    ["warn", "[call]", "b", { code: "forbidden" }],
    ["error", "[call]", "c", { status: 500 }],
  ]);
});

test("an Error reaches the console as the same object, with its stack", () => {
  const { log, lines } = kept("call");
  const error = new TypeError("no track");
  log.error("join failed", { error: asError(error) });
  expect((lines[0]![3] as { error: Error }).error).toBe(error);
  expect(asError("gone").message).toBe("gone");
});

test("the details of a failure have its code and status, never the server's text", () => {
  const text = "owner must be a member email: ana@example.com, bia@example.com";
  const refusals: unknown[] = [
    text,
    { ok: false, error: text },
    new Error(text),
    Object.assign(new Error(text), { status: 409 }),
    new SyntaxError(`Unexpected token 'o', "${text}" is not valid JSON`),
  ];
  for (const refusal of refusals) {
    const details = failureDetails(refusal);
    expect(Object.values(details).some((v) => v instanceof Error)).toBe(false);
    expect(JSON.stringify(details)).not.toContain("@");
  }
  expect(failureDetails(refusals[3])).toMatchObject({ status: 409 });
  expect(failureDetails({ error: "x", code: "forbidden" })).toEqual({
    code: "forbidden",
  });
});

test("the browser's own error stays whole in the details of a failure", () => {
  const error = new TypeError("Failed to fetch");
  expect(failureDetails(error).error).toBe(error);
});
