// The runner restarts herdr-core when it has no holder (after an app update), at most once in 5 minutes
// (cli/hcHolder.ts).
import { expect, test } from "bun:test";
import {
  HC_ERROR_MAX,
  HC_RESTART_BACKOFF_MS,
  hcErrorText,
  isNoHolder,
  parseHcError,
  shouldRestartHc,
} from "../cli/hcHolder";

const noHolder = JSON.stringify({
  error: {
    hint: "run hc server restart on this machine, then retry",
    kind: "unavailable",
    message:
      "no holder: the holder of this core is from another version and does not answer the protocol of this hc " +
      "x".repeat(200),
  },
});

test("the error text is hc's stderr, whole up to HC_ERROR_MAX, on one line", () => {
  const err = Object.assign(new Error("Command failed: hc run --json"), {
    stderr: Buffer.from(`${noHolder}\n`),
  });
  const text = hcErrorText(err);
  expect(text.length).toBeGreaterThan(160);
  expect(text).toContain("no holder");
  expect(text).toContain("run hc server restart");
  expect(text).not.toContain("\n");
  const long = hcErrorText({ stderr: "y".repeat(5000) });
  expect(long.length).toBe(HC_ERROR_MAX);
});

test("without stderr, the error text is the error's message", () => {
  expect(hcErrorText(new Error("spawn hc ENOENT"))).toBe("spawn hc ENOENT");
  expect(hcErrorText({ stderr: Buffer.from(""), message: "boom" })).toBe(
    "boom",
  );
});

test("a no-holder error is found in hc's JSON error", () => {
  const e = parseHcError(noHolder);
  expect(e?.kind).toBe("unavailable");
  expect(isNoHolder(e)).toBe(true);
  // The fields at the top, and a prefix before the JSON.
  expect(
    isNoHolder(
      parseHcError(
        'hc: {"kind":"unavailable","message":"no holder: x","hint":"h"}',
      ),
    ),
  ).toBe(true);
});

test("other errors are not a no-holder error", () => {
  expect(
    isNoHolder(
      parseHcError(
        '{"error":{"kind":"not_found","message":"no terminal \\"a\\""}}',
      ),
    ),
  ).toBe(false);
  expect(
    isNoHolder(
      parseHcError('{"error":{"kind":"unavailable","message":"busy"}}'),
    ),
  ).toBe(false);
  expect(parseHcError("spawn hc ENOENT")).toBeNull();
  expect(parseHcError("{not json")).toBeNull();
  expect(isNoHolder(null)).toBe(false);
});

test("the runner restarts the core at most once in HC_RESTART_BACKOFF_MS", () => {
  const t0 = 1_000_000;
  expect(shouldRestartHc(0, t0)).toBe(true);
  expect(shouldRestartHc(t0, t0 + 15_000)).toBe(false);
  expect(shouldRestartHc(t0, t0 + HC_RESTART_BACKOFF_MS - 1)).toBe(false);
  expect(shouldRestartHc(t0, t0 + HC_RESTART_BACKOFF_MS)).toBe(true);
  expect(HC_RESTART_BACKOFF_MS).toBe(5 * 60_000);
});

test("a no-holder error longer than HC_ERROR_MAX is still found in the whole stderr", () => {
  const long = JSON.stringify({
    error: { kind: "unavailable", message: `no holder: ${"z".repeat(2000)}` },
  });
  const err = { stderr: Buffer.from(long) };
  expect(parseHcError(hcErrorText(err))).toBeNull();
  expect(isNoHolder(parseHcError(hcErrorText(err, Infinity)))).toBe(true);
});
